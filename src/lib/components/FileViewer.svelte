<script lang="ts">
  import { CircleAlert, Download, LoaderCircle, X } from '@lucide/svelte';
  import { onMount } from 'svelte';
  import { fileContentType, previewKind } from '#lib/files.ts';
  import type { SharedFile } from '#lib/files.ts';
  import type { ErrorCode } from '#lib/api.ts';
  import type { Messages } from '#lib/i18n.ts';
  import { decodeText, readPreviewBytes, TEXT_PREVIEW_BYTES } from '#lib/preview.ts';

  let { file, t, onClose }: { file: SharedFile; t: Messages; onClose: () => void } = $props();

  let dialog: HTMLDialogElement;
  let closeButton: HTMLButtonElement;
  let kind = $derived(previewKind(file.name));
  let error = $state<ErrorCode>();
  let text = $state('');
  let ready = $state(false);

  onMount(() => {
    const abort = new AbortController();
    dialog.showModal();
    closeButton.focus();

    async function prepare() {
      if (kind === 'image') return;
      if (kind === 'pdf' && !navigator.pdfViewerEnabled) {
        error = 'pdfUnavailable';
        return;
      }

      try {
        const bytes = await readPreviewBytes(
          file.url,
          fileContentType(file.name),
          kind === 'pdf' ? 1024 : TEXT_PREVIEW_BYTES,
          AbortSignal.any([abort.signal, AbortSignal.timeout(12_000)]),
        );
        if (kind === 'pdf') {
          if (!decodeText(bytes).includes('%PDF-')) throw new Error('Invalid PDF signature');
        } else {
          text = decodeText(bytes);
        }
        ready = true;
      } catch {
        if (!abort.signal.aborted) error = 'previewFailed';
      }
    }

    void prepare();
    return () => abort.abort();
  });

  let loading = $derived(!ready && !error);
</script>

<dialog
  class="dialog viewer-dialog"
  bind:this={dialog}
  onclose={onClose}
  aria-labelledby="preview-title"
>
  <div class="dialog-header">
    <div class="min-w-0">
      <p class="hint">{t.preview}</p>
      <h2 id="preview-title"><bdi>{file.name}</bdi></h2>
    </div>
    <div class="dialog-controls">
      <a class="button secondary" href={file.downloadUrl} download={file.name}>
        <Download size={17} aria-hidden="true" /><span>{t.download}</span>
      </a>
      <button
        bind:this={closeButton}
        class="icon-button"
        type="button"
        aria-label={t.close}
        onclick={() => dialog.close()}
      >
        <X size={20} aria-hidden="true" />
      </button>
    </div>
  </div>
  <div class="preview-body">
    {#if error}
      <p class="preview-state" role="status">
        <CircleAlert size={20} aria-hidden="true" />{t.errors[error]}
      </p>
    {:else}
      {#if loading}
        <p class="preview-state" role="status">
          <LoaderCircle size={18} class="spin" aria-hidden="true" />{t.previewLoading}
        </p>
      {/if}
      {#if kind === 'image'}
        <img
          class={['preview-image', { loading }]}
          src={file.url}
          alt={file.name}
          referrerpolicy="no-referrer"
          onload={() => {
            ready = true;
          }}
          onerror={() => {
            error = 'previewFailed';
          }}
        />
      {:else if kind === 'pdf' && ready}
        <p class="preview-note hint">{t.pdfHelp}</p>
        <iframe
          src={file.url}
          title={file.name}
          referrerpolicy="no-referrer"
          onerror={() => {
            error = 'previewFailed';
          }}
        ></iframe>
      {:else if kind === 'text' && ready}
        {#if file.size > TEXT_PREVIEW_BYTES}<p class="preview-note hint">{t.previewExcerpt}</p>{/if}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex (Allow keyboard scrolling in the text preview.) -->
        <div class="preview-text" role="region" aria-label={t.preview} tabindex="0">
          <pre>{text}</pre>
        </div>
      {/if}
    {/if}
  </div>
</dialog>
