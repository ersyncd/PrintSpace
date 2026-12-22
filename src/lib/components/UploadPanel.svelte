<script lang="ts">
  import { CircleAlert, CloudUpload, FilePlus2, LockKeyhole, Upload } from '@lucide/svelte';
  import { RequestError } from '#lib/api.ts';
  import type { ErrorCode, UploadGrant } from '#lib/api.ts';
  import { manageFiles } from '#lib/client.ts';
  import { fileFormat, formatSize, MAX_FILE_BYTES, MAX_FILES, safeFileName } from '#lib/files.ts';
  import type { Messages } from '#lib/i18n.ts';

  let {
    t,
    locale,
    enabled,
    loading,
    uploadPinRequired,
    onUploaded,
  }: {
    t: Messages;
    locale: string;
    enabled: boolean;
    loading: boolean;
    uploadPinRequired: boolean;
    onUploaded: () => Promise<void>;
  } = $props();

  type Status = 'ready' | 'authorizing' | 'uploading' | 'uploaded' | 'failed';
  type QueuedFile = {
    file: File;
    name: string;
    admin: boolean;
    valid: boolean;
    status: Status;
    error?: ErrorCode;
    percent: number;
  };

  let picker: HTMLInputElement;
  let queue = $state<QueuedFile[]>([]);
  let busy = $state(false);
  let dragActive = $state(false);
  let dragDepth = 0;
  let adminPin = $state('');
  let uploadPin = $state('');
  let selectionTooLarge = $state(false);
  let formError = $state<ErrorCode>();
  let pending = $derived(queue.filter((item) => item.valid && item.status !== 'uploaded'));
  let needsAdmin = $derived(pending.some((item) => item.admin));
  let standardOnly = $derived(needsAdmin && !adminPin && pending.some((item) => !item.admin));

  function clearSelection() {
    queue = [];
    selectionTooLarge = false;
    formError = undefined;
    uploadPin = '';
    adminPin = '';
  }

  function selectFiles(files: File[]) {
    if (!enabled || busy || !files.length) return;
    if (files.length > MAX_FILES) {
      selectionTooLarge = true;
      return;
    }

    clearSelection();
    queue = files.map((file) => {
      const safeName = safeFileName(file.name);
      const error = !safeName
        ? 'nameInvalid'
        : file.size < 1 || file.size > MAX_FILE_BYTES
          ? 'sizeInvalid'
          : undefined;
      return {
        file,
        name: safeName ?? file.name,
        admin: !!safeName && !fileFormat(safeName),
        valid: !error,
        status: error ? 'failed' : 'ready',
        error,
        percent: 0,
      };
    });
  }

  function onDragEnter(event: DragEvent) {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    dragDepth += 1;
    dragActive = enabled && !busy;
  }

  function onDragLeave() {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dragActive = false;
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    dragDepth = 0;
    dragActive = false;
    selectFiles(Array.from(event.dataTransfer?.files ?? []));
  }

  async function startUpload(event: SubmitEvent) {
    event.preventDefault();
    if (!enabled || busy) return;
    formError = undefined;

    if (uploadPinRequired && !/^[0-9]{6}$/.test(uploadPin)) {
      formError = 'uploadPinInvalid';
      return;
    }

    const targets = pending.filter((item) => !item.admin || !!adminPin);
    if (!targets.length) {
      formError = 'adminPinInvalid';
      return;
    }

    busy = true;
    for (const item of targets) {
      item.status = 'authorizing';
      item.error = undefined;
      item.percent = 0;
    }

    try {
      const { grants } = await manageFiles<{ grants: UploadGrant[] }>({
        action: 'upload',
        files: targets.map(({ file }) => ({ name: file.name, size: file.size })),
        uploadPin,
        adminPin,
      });

      if (!Array.isArray(grants) || grants.length !== targets.length) {
        throw new RequestError('uploadFailed');
      }

      const approved = targets.flatMap((item, index) => {
        const grant = grants[index]!;
        if ('error' in grant) {
          item.error = grant.error;
          item.status = 'failed';
          return [];
        }
        return [{ item, grant }];
      });

      if (approved.length) {
        const { put } = await import('@vercel/blob/client');
        for (let start = 0; start < approved.length; start += 3) {
          await Promise.all(
            approved.slice(start, start + 3).map(async ({ item, grant }) => {
              item.status = 'uploading';
              try {
                await put(grant.pathname, item.file, {
                  access: 'public',
                  token: grant.clientToken,
                  contentType: grant.contentType,
                  onUploadProgress: ({ percentage }) => {
                    item.percent = Math.floor(percentage);
                  },
                });
                item.status = 'uploaded';
              } catch {
                item.status = 'failed';
                item.error = 'uploadFailed';
              }
            }),
          );
        }
      }
    } catch (error) {
      formError = error instanceof RequestError ? error.code : 'uploadFailed';
      for (const item of targets) {
        if (item.status === 'authorizing' || item.status === 'uploading') {
          item.status = 'failed';
          item.error = formError;
        }
      }
    } finally {
      adminPin = '';
      uploadPin = '';
      busy = false;
    }

    if (targets.some((item) => item.status === 'uploaded')) await onUploaded();
  }
</script>

<section aria-labelledby="upload-title" class="upload-section">
  <h2 id="upload-title" class="section-title">{t.uploadTitle}</h2>
  <div
    class={['drop-zone', { 'drag-active': dragActive }]}
    ondragenter={onDragEnter}
    ondragleave={onDragLeave}
    ondragover={(event) => event.preventDefault()}
    ondrop={onDrop}
    role="region"
    aria-labelledby="upload-title"
  >
    <div class="drop-icon"><CloudUpload size={27} aria-hidden="true" /></div>
    <div class="drop-copy">
      <p>{t.dropTitle}</p>
      <span>{t.dropHint}</span>
    </div>
    <button
      class="button primary choose-button"
      type="button"
      disabled={!enabled || busy}
      onclick={() => picker.click()}
    >
      <FilePlus2 size={17} aria-hidden="true" />
      {t.chooseFiles}
    </button>
    <input
      type="file"
      multiple
      hidden
      bind:this={picker}
      aria-label={t.chooseFiles}
      onchange={(event) => {
        selectFiles(Array.from(event.currentTarget.files ?? []));
        event.currentTarget.value = '';
      }}
    />
  </div>
  <p class="hint upload-formats">{t.formats}</p>
  {#if !loading && !enabled}
    <p class="hint">{t.noUploadAccess}</p>
  {/if}
  {#if selectionTooLarge}
    <p class="inline-error" role="alert">
      <CircleAlert size={16} aria-hidden="true" />{t.selectionTooLarge}
    </p>
  {/if}

  {#if queue.length}
    <form class="queue" onsubmit={startUpload} novalidate>
      <ul aria-live="polite" class="queue-list">
        {#each queue as item}
          <li class="queue-row">
            <div class="queue-info">
              <bdi class="queue-name">{item.name}</bdi>
              <span class="hint">{formatSize(item.file.size, locale)}</span>
              {#if item.admin && item.status !== 'uploaded'}
                <span class="pin-tag">
                  <LockKeyhole size={13} aria-hidden="true" />{t.adminOnly}
                </span>
              {/if}
            </div>
            {#if item.status === 'uploading'}
              <div class="queue-progress">
                <progress max="100" value={item.percent} aria-label={item.name}></progress>
                <span aria-hidden="true">{item.percent}%</span>
              </div>
            {:else if item.error}
              <p class="inline-error">{t.errors[item.error]}</p>
            {:else if item.status !== 'failed'}
              <p class={['hint', { success: item.status === 'uploaded' }]}>{t[item.status]}</p>
            {/if}
          </li>
        {/each}
      </ul>

      {#if pending.length && (uploadPinRequired || needsAdmin)}
        <div class="pin-fields">
          {#if uploadPinRequired}
            <label>
              <span>{t.uploadPin}</span>
              <input
                type="password"
                inputmode="numeric"
                maxlength="6"
                autocomplete="off"
                placeholder={t.pinHint}
                bind:value={uploadPin}
                disabled={busy}
              />
            </label>
          {/if}
          {#if needsAdmin}
            <label>
              <span>{t.adminPin}</span>
              <input
                type="password"
                inputmode="numeric"
                maxlength="6"
                autocomplete="off"
                placeholder={t.pinHint}
                bind:value={adminPin}
                disabled={busy}
              />
            </label>
          {/if}
        </div>
      {/if}
      {#if standardOnly}
        <p class="hint">{t.sendAdminLater}</p>
      {/if}
      {#if formError}
        <p class="inline-error" role="alert">{t.errors[formError]}</p>
      {/if}
      <div class="queue-actions">
        <button type="button" class="button secondary" onclick={clearSelection} disabled={busy}>
          {t.clearSelection}
        </button>
        {#if pending.length}
          <button class="button primary" type="submit" disabled={busy || !enabled}>
            <Upload size={17} aria-hidden="true" />
            {busy ? t.uploading : standardOnly ? t.uploadStandard : t.uploadAction}
          </button>
        {/if}
      </div>
    </form>
  {/if}
</section>
