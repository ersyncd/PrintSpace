<script lang="ts">
  import { Trash2, X } from '@lucide/svelte';
  import { onMount, tick } from 'svelte';
  import { RequestError } from '#lib/api.ts';
  import type { ErrorCode } from '#lib/api.ts';
  import { manageFiles } from '#lib/client.ts';
  import type { SharedFile } from '#lib/files.ts';
  import type { Messages } from '#lib/i18n.ts';

  let {
    file,
    t,
    onDeleted,
    onClose,
  }: {
    file: SharedFile;
    t: Messages;
    onDeleted: (pathname: string) => void;
    onClose: () => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let input: HTMLInputElement;
  let pin = $state('');
  let error = $state<ErrorCode>();
  let busy = $state(false);

  onMount(() => {
    dialog.showModal();
    input.focus();
  });

  async function confirmDelete(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    if (!/^[0-9]{6}$/.test(pin)) {
      error = 'adminPinInvalid';
      input.focus();
      return;
    }

    busy = true;
    error = undefined;
    try {
      await manageFiles({ action: 'delete', pathname: file.pathname, adminPin: pin });
      onDeleted(file.pathname);
      dialog.close();
    } catch (failure) {
      error = failure instanceof RequestError ? failure.code : 'deleteFailed';
    } finally {
      pin = '';
      busy = false;
      if (error) {
        await tick();
        input.focus();
      }
    }
  }
</script>

<dialog
  class="dialog delete-dialog"
  bind:this={dialog}
  aria-labelledby="delete-title"
  aria-describedby="delete-description"
  onclose={onClose}
  oncancel={(event) => {
    if (busy) event.preventDefault();
  }}
>
  <div class="dialog-header">
    <h2 id="delete-title">{t.deleteTitle}</h2>
    <button
      class="icon-button"
      type="button"
      aria-label={t.close}
      disabled={busy}
      onclick={() => dialog.close()}
    >
      <X size={20} aria-hidden="true" />
    </button>
  </div>
  <form class="delete-form" onsubmit={confirmDelete} novalidate>
    <p id="delete-description">
      <bdi class="delete-name">{file.name}</bdi><span class="hint">{t.deleteDescription}</span>
    </p>
    <div class="pin-fields">
      <label>
        <span>{t.adminPin}</span>
        <input
          bind:this={input}
          bind:value={pin}
          type="password"
          inputmode="numeric"
          autocomplete="off"
          maxlength="6"
          placeholder={t.pinHint}
          disabled={busy}
        />
      </label>
    </div>
    {#if error}<p class="inline-error" role="alert">{t.errors[error]}</p>{/if}
    <div class="queue-actions">
      <button type="button" class="button secondary" disabled={busy} onclick={() => dialog.close()}>
        {t.cancel}
      </button>
      <button class="button danger" type="submit" disabled={busy}>
        <Trash2 size={16} aria-hidden="true" />
        {busy ? t.deleting : t.delete}
      </button>
    </div>
  </form>
</dialog>
