<script lang="ts">
  import {
    Archive,
    ChevronDown,
    CircleAlert,
    Clock3,
    Download,
    File,
    FileImage,
    FileSpreadsheet,
    FileText,
    FolderOpen,
    Globe,
    Info,
    LoaderCircle,
    Presentation,
    Printer,
    RefreshCw,
    Trash2,
  } from '@lucide/svelte';
  import { onMount, tick } from 'svelte';
  import { RequestError } from '#lib/api.ts';
  import type { ErrorCode } from '#lib/api.ts';
  import { listFiles } from '#lib/client.ts';
  import DeleteDialog from '#lib/components/DeleteDialog.svelte';
  import FileViewer from '#lib/components/FileViewer.svelte';
  import UploadPanel from '#lib/components/UploadPanel.svelte';
  import {
    dayKey,
    fileFormat,
    formatSize,
    groupFiles,
    previewKind,
    TIME_ZONE,
    withinRetention,
  } from '#lib/files.ts';
  import type { SharedFile } from '#lib/files.ts';
  import { locales, translations } from '#lib/i18n.ts';
  import type { Language } from '#lib/i18n.ts';

  let language = $state<Language>('en');
  let t = $derived(translations[language]);
  let locale = $derived(locales[language]);
  let languageReady = $state(false);

  let clock = $state(Date.now());
  let today = $derived(dayKey(new Date(clock)));
  let files = $state<SharedFile[]>([]);
  let listedFiles = $derived(
    files.filter((file) => withinRetention(new Date(file.uploadedAt), clock)),
  );
  let groups = $derived(groupFiles(listedFiles));
  let totalSize = $derived(listedFiles.reduce((sum, file) => sum + file.size, 0));
  let manuallyOpen = $state<Record<string, boolean>>({});
  let listError = $state<ErrorCode>();
  let loaded = $state(false);
  let loading = $state(true);
  let writesAvailable = $state(false);
  let uploadPinRequired = $state(false);
  let requestId = 0;
  let viewer = $state<SharedFile>();
  let deleteTarget = $state<SharedFile>();
  let deleted = $state(false);
  let refreshButton: HTMLButtonElement;

  let dateFormat = $derived(
    new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: TIME_ZONE }),
  );
  let timeFormat = $derived(
    new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: TIME_ZONE,
    }),
  );

  onMount(() => {
    try {
      if (localStorage.getItem('printspace-language') === 'id') setLanguage('id');
    } catch {
      // The room works when the browser disables local storage.
    }
    languageReady = true;
    clock = Date.now();
    const timer = setInterval(() => {
      clock = Date.now();
    }, 30_000);
    void loadLibrary();
    return () => clearInterval(timer);
  });

  function setLanguage(next: Language) {
    language = next;
    document.documentElement.lang = next;
    try {
      localStorage.setItem('printspace-language', next);
    } catch {
      // Keep the current tab's selection even if persistence is unavailable.
    }
  }

  async function loadLibrary(fresh = false) {
    const id = ++requestId;
    loading = true;
    listError = undefined;
    try {
      const result = await listFiles(fresh);
      if (id !== requestId) return;
      files = result.files;
      writesAvailable = result.writesAvailable;
      uploadPinRequired = result.uploadPinRequired;
      loaded = true;
    } catch (error) {
      if (id !== requestId) return;
      listError = error instanceof RequestError ? error.code : 'storageUnavailable';
    } finally {
      if (id === requestId) loading = false;
    }
  }

  function isOpen(date: string) {
    return manuallyOpen[date] ?? date === today;
  }

  function removeFile(pathname: string) {
    files = files.filter((file) => file.pathname !== pathname);
    deleted = true;
    void loadLibrary(true);
  }

  async function closeDelete() {
    deleteTarget = undefined;
    if (deleted) {
      await tick();
      refreshButton.focus();
    }
  }

  function describeFile(name: string) {
    const format = fileFormat(name);
    if (format === 'pdf') return { icon: FileText, color: 'red' };
    if (previewKind(name) === 'image') return { icon: FileImage, color: 'violet' };
    if (format === 'zip') return { icon: Archive, color: 'amber' };
    if (format === 'xls' || format === 'xlsx') return { icon: FileSpreadsheet, color: 'green' };
    if (format === 'ppt' || format === 'pptx') return { icon: Presentation, color: 'amber' };
    if (format) return { icon: FileText, color: 'blue' };
    return { icon: File, color: 'neutral' };
  }
</script>

<svelte:head>
  <title>{t.title} · PrintSpace</title>
  <meta name="description" content={t.subtitle} />
  <meta name="theme-color" content="#f7f9f8" media="(prefers-color-scheme: light)" />
  <meta name="theme-color" content="#111917" media="(prefers-color-scheme: dark)" />
  <link rel="icon" href="/favicon.png" type="image/png" />
</svelte:head>

<header class="topbar">
  <div class="shell topbar-inner">
    <a class="brand" href="/" aria-label="PrintSpace">
      <span class="brand-mark"><Printer size={21} strokeWidth={2.15} aria-hidden="true" /></span>
      <span>PrintSpace</span>
    </a>
    <label class="language-picker">
      <Globe size={16} aria-hidden="true" />
      <span class="sr-only">{t.language}</span>
      <select
        value={language}
        disabled={!languageReady}
        onchange={(event) => setLanguage(event.currentTarget.value === 'id' ? 'id' : 'en')}
      >
        <option value="en" lang="en">English</option>
        <option value="id" lang="id">Indonesia</option>
      </select>
      <ChevronDown size={14} aria-hidden="true" />
    </label>
  </div>
</header>

<main class="shell main-content">
  <div class="intro">
    <h1>{t.title}</h1>
    <p>{t.subtitle}</p>
  </div>

  <aside class="notice">
    <p><Info size={17} aria-hidden="true" />{t.publicNotice}</p>
    <p><Clock3 size={16} aria-hidden="true" />{t.retention}</p>
  </aside>

  <UploadPanel
    {t}
    {locale}
    {uploadPinRequired}
    loading={loading && !loaded}
    enabled={writesAvailable}
    onUploaded={() => loadLibrary(true)}
  />

  <section class="library" aria-labelledby="library-title">
    <div class="library-header">
      <div>
        <h2 id="library-title" class="section-title">{t.library}</h2>
        {#if loaded}
          <p class="hint summary">
            {t.fileCount(listedFiles.length)} <span aria-hidden="true">·</span>
            {formatSize(totalSize, locale)}
          </p>
        {/if}
      </div>
      <button
        class="button secondary refresh-button"
        type="button"
        bind:this={refreshButton}
        onclick={() => {
          if (!loading) void loadLibrary(true);
        }}
        aria-disabled={loading}
        aria-label={t.refresh}
        title={t.refresh}
      >
        <RefreshCw size={17} class={loading ? 'spin' : ''} aria-hidden="true" />
        <span>{t.refresh}</span>
      </button>
    </div>

    {#if deleted}
      <p class="feedback success" role="status">{t.deleted}</p>
    {/if}
    {#if listError}
      <p class="feedback inline-error" role="alert">
        <CircleAlert size={18} aria-hidden="true" />{t.errors[listError]}
      </p>
    {/if}

    {#if loading && !loaded}
      <div class="library-state" role="status">
        <LoaderCircle class="spin" size={24} aria-hidden="true" />
        <p>{t.loading}</p>
      </div>
    {:else if loaded && !groups.length}
      <div class="library-state">
        <div class="empty-icon"><FolderOpen size={25} aria-hidden="true" /></div>
        <p class="empty-title">{t.emptyTitle}</p>
        <p class="hint">{t.emptyBody}</p>
      </div>
    {:else if groups.length}
      <div class="date-groups">
        {#each groups as group (group.date)}
          <div class="date-group">
            <button
              type="button"
              class="date-toggle"
              aria-expanded={isOpen(group.date)}
              aria-controls={`day-${group.date}`}
              onclick={() => {
                manuallyOpen[group.date] = !isOpen(group.date);
              }}
            >
              <ChevronDown
                class={isOpen(group.date) ? '' : 'chevron-closed'}
                size={17}
                aria-hidden="true"
              />
              <span class="group-date">
                {#if group.date === today}<strong>{t.today}</strong>{/if}
                <time datetime={group.date}>{dateFormat.format(new Date(group.date))}</time>
              </span>
              <span class="group-count">{t.fileCount(group.files.length)}</span>
            </button>

            <div id={`day-${group.date}`} hidden={!isOpen(group.date)}>
              <div class="file-grid list-columns" aria-hidden="true">
                <span>{t.name}</span><span>{t.time} (WIB)</span><span>{t.size}</span><span>
                  {t.actions}
                </span>
              </div>
              <ul>
                {#each group.files as file (file.pathname)}
                  {const style = $derived(describeFile(file.name))}
                  {const time = $derived(timeFormat.format(new Date(file.uploadedAt)))}
                  {const size = $derived(formatSize(file.size, locale))}
                  <li class="file-grid file-row">
                    <div class="file-main">
                      <span class="file-icon {style.color}">
                        <style.icon size={19} aria-hidden="true" />
                      </span>
                      <div class="min-w-0">
                        {#if previewKind(file.name)}
                          <button
                            class="file-name preview-link"
                            type="button"
                            title={file.name}
                            onclick={() => {
                              viewer = file;
                            }}
                          >
                            <bdi>{file.name}</bdi>
                          </button>
                        {:else}
                          <span class="file-name" title={file.name}><bdi>{file.name}</bdi></span>
                        {/if}
                        <div class="mobile-meta">
                          <time datetime={file.uploadedAt}>{time} WIB</time> · {size}
                        </div>
                      </div>
                    </div>
                    <time
                      class="desktop-meta"
                      datetime={file.uploadedAt}
                      aria-label={`${time} WIB`}
                    >
                      {time}
                    </time>
                    <span class="desktop-meta">{size}</span>
                    <div class="file-actions">
                      <a
                        class="icon-button"
                        href={file.downloadUrl}
                        download={file.name}
                        aria-label={`${t.download} ${file.name}`}
                        title={t.download}
                      >
                        <Download size={18} aria-hidden="true" />
                      </a>
                      {#if writesAvailable}
                        <button
                          class="icon-button delete-button"
                          type="button"
                          aria-label={`${t.delete} ${file.name}`}
                          title={t.delete}
                          onclick={() => {
                            deleted = false;
                            deleteTarget = file;
                          }}
                        >
                          <Trash2 size={17} aria-hidden="true" />
                        </button>
                      {/if}
                    </div>
                  </li>
                {/each}
              </ul>
            </div>
          </div>
        {/each}
      </div>
    {/if}
  </section>
</main>

{#if viewer}
  <FileViewer
    file={viewer}
    {t}
    onClose={() => {
      viewer = undefined;
    }}
  />
{/if}
{#if deleteTarget}
  <DeleteDialog file={deleteTarget} {t} onDeleted={removeFile} onClose={closeDelete} />
{/if}
