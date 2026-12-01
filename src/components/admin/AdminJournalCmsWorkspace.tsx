import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  BookOpen,
  Eye,
  History,
  PenSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
} from 'lucide-react';
import {
  CMS_ARTICLE_CATEGORIES,
  CMS_ARTICLE_STATUSES,
  cmsDocToEditorialText,
  formatCmsCategoryLabel,
  parseEditorialTextToCmsDoc,
  type CmsArticleCategory,
  type CmsArticleStatus,
} from '../../domain/cms-seo.ts';
import { ApiClientError } from '../../lib/auth-client.ts';
import { cmsSeoApi } from '../../lib/cms-seo-client.ts';
import type { CmsArticleDto } from '../../services/cms-seo-store.ts';
import { CmsDocumentRenderer } from '../storefront/CmsDocumentRenderer.tsx';
import { Button, StatusIndicator, type SemanticTone } from '../ui/Primitives.tsx';

export interface AdminJournalCmsWorkspaceProps {
  authToken: string;
}

function articleStatusTone(status: CmsArticleStatus): SemanticTone {
  switch (status) {
    case 'published':
      return 'nominal';
    case 'scheduled':
      return 'warning';
    case 'draft':
    case 'archived':
      return 'muted';
  }
}

export function AdminJournalCmsWorkspace({ authToken }: AdminJournalCmsWorkspaceProps) {
  const [articles, setArticles] = useState<CmsArticleDto[]>([]);
  const [summary, setSummary] = useState({ total: 0, published: 0, scheduled: 0, drafts: 0 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creatingNew, setCreatingNew] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);

  // Editor form state
  const [slug, setSlug] = useState('');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [category, setCategory] = useState<CmsArticleCategory>('craft_heritage');
  const [status, setStatus] = useState<CmsArticleStatus>('draft');
  const [excerpt, setExcerpt] = useState('');
  const [editorialText, setEditorialText] = useState('');
  const [metaTitle, setMetaTitle] = useState('');
  const [metaDescription, setMetaDescription] = useState('');
  const [scheduledPublishAt, setScheduledPublishAt] = useState('');
  const [changeSummary, setChangeSummary] = useState('Updated editorial draft');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rollingBackRev, setRollingBackRev] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const hydrateEditor = useCallback((article: CmsArticleDto) => {
    setSlug(article.slug);
    setTitle(article.title);
    setSubtitle(article.subtitle);
    setCategory(article.category);
    setStatus(article.status);
    setExcerpt(article.excerpt);
    setEditorialText(cmsDocToEditorialText(article.contentDoc));
    setMetaTitle(article.metaTitle);
    setMetaDescription(article.metaDescription);
    setScheduledPublishAt(
      article.scheduledPublishAt ? article.scheduledPublishAt.slice(0, 16) : '',
    );
    setChangeSummary('Refined craft notes and headings');
  }, []);

  const loadArticles = useCallback(
    async (preferId?: string) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await cmsSeoApi.listAdminArticles(authToken);
        setArticles(res.articles);
        setSummary(res.summary);
        const chosen =
          (preferId ? res.articles.find((a) => a.id === preferId) : null) ??
          res.articles.find((a) => a.id === selectedId) ??
          res.articles[0] ??
          null;
        if (chosen && !creatingNew) {
          setSelectedId(chosen.id);
          hydrateEditor(chosen);
        }
      } catch (err) {
        setErrorMsg(
          err instanceof ApiClientError ? err.message : 'Unable to load journal articles.',
        );
      } finally {
        setLoading(false);
      }
    },
    [authToken, selectedId, creatingNew, hydrateEditor],
  );

  useEffect(() => {
    void loadArticles();
  }, [authToken]);

  const activeArticle = creatingNew
    ? null
    : articles.find((a) => a.id === selectedId) ?? articles[0] ?? null;

  const startNewDraft = () => {
    setCreatingNew(true);
    setSelectedId(null);
    setPreviewMode(false);
    setSlug('');
    setTitle('');
    setSubtitle('');
    setCategory('craft_heritage');
    setStatus('draft');
    setExcerpt('');
    setEditorialText(
      '## Craft Origin\n\nDescribe the regional artisan studio, materials, and daily care steps.\n\n- Keep language factual and dignified\n- Never inject raw HTML',
    );
    setMetaTitle('');
    setMetaDescription('');
    setScheduledPublishAt('');
    setChangeSummary('Initial draft');
    setErrorMsg(null);
    setNoticeMsg(null);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setNoticeMsg(null);

    const parsedDoc = parseEditorialTextToCmsDoc(editorialText);
    const scheduledIso =
      status === 'scheduled' && scheduledPublishAt
        ? new Date(scheduledPublishAt).toISOString()
        : null;

    try {
      if (creatingNew) {
        const { article } = await cmsSeoApi.createAdminArticle(authToken, {
          slug: slug || title,
          title,
          subtitle,
          category,
          status,
          excerpt,
          contentDoc: parsedDoc,
          metaTitle: metaTitle || undefined,
          metaDescription: metaDescription || undefined,
          scheduledPublishAt: scheduledIso,
        });
        setCreatingNew(false);
        setSelectedId(article.id);
        hydrateEditor(article);
        setNoticeMsg(
          `Created "${article.title}" (${article.status}) as Revision #${article.currentRevisionNumber}.`,
        );
        await loadArticles(article.id);
      } else if (activeArticle) {
        const { article } = await cmsSeoApi.updateAdminArticle(authToken, activeArticle.id, {
          title,
          subtitle,
          category,
          status,
          excerpt,
          contentDoc: parsedDoc,
          metaTitle: metaTitle || undefined,
          metaDescription: metaDescription || undefined,
          scheduledPublishAt: scheduledIso,
          changeSummary: changeSummary.trim() || 'Updated editorial article',
        });
        hydrateEditor(article);
        setNoticeMsg(
          `Saved Revision #${article.currentRevisionNumber} (${article.status}) and recorded audit log.`,
        );
        await loadArticles(article.id);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to save journal article.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRollback = async (revisionNumber: number) => {
    if (!activeArticle) return;
    setRollingBackRev(revisionNumber);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const { article } = await cmsSeoApi.rollbackAdminArticle(authToken, activeArticle.id, {
        targetRevisionNumber: revisionNumber,
        reason: `Restored Revision #${revisionNumber} from Owner Journal CMS`,
      });
      hydrateEditor(article);
      setNoticeMsg(
        `Rolled back to Revision #${revisionNumber} (saved as new Revision #${article.currentRevisionNumber}).`,
      );
      await loadArticles(article.id);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to roll back revision.',
      );
    } finally {
      setRollingBackRev(null);
    }
  };

  const previewDoc = parseEditorialTextToCmsDoc(editorialText);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#DFD6C7] pb-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
            Editorial CMS &middot; Stage 10
          </p>
          <h1 className="mt-1.5 font-display text-3xl font-semibold text-[#1C1714]">
            Journal CMS &amp; Revision History
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          <StatusIndicator tone="nominal" label="Sanitized JSON · Zero Raw HTML" />
          <Button variant="primary" size="sm" onClick={startNewDraft}>
            <Plus className="h-3.5 w-3.5" />
            <span>New Article</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void loadArticles()}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* 4-Column Stat Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-[#DFD6C7] bg-white divide-y sm:divide-y-0 sm:divide-x divide-[#DFD6C7]">
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
            Total Editions
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#1C1714]">
            {summary.total}
          </p>
          <p className="mt-1 text-xs text-[#5A4F47]">Structured JSON documents</p>
        </div>
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
            Published
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#2D5A3D]">
            {summary.published}
          </p>
          <p className="mt-1 text-xs text-[#5A4F47]">Live on /journal &amp; sitemap.xml</p>
        </div>
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
            Scheduled
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#B45309]">
            {summary.scheduled}
          </p>
          <p className="mt-1 text-xs text-[#5A4F47]">Auto-publishes on IST timestamp</p>
        </div>
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
            Hidden Drafts
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#5A4F47]">
            {summary.drafts}
          </p>
          <p className="mt-1 text-xs text-[#5A4F47]">Excluded from storefront &amp; SEO</p>
        </div>
      </section>

      {errorMsg && (
        <div className="border-l-2 border-[#991B1B] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
          {errorMsg}
        </div>
      )}
      {noticeMsg && (
        <div className="border-l-2 border-[#2D5A3D] bg-[#F2F7F4] px-4 py-3 text-sm text-[#2D5A3D]">
          {noticeMsg}
        </div>
      )}

      {loading ? (
        <div className="border border-[#DFD6C7] bg-white p-8 text-sm text-[#5A4F47]">
          Loading journal articles...
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Queue */}
          <div className="xl:col-span-4 border border-[#DFD6C7] bg-white overflow-hidden">
            <div className="border-b border-[#E6DDD0] bg-[#FAF7F2] px-4 py-3 flex items-center gap-2">
              <BookOpen className="h-3.5 w-3.5 text-[#9A6B2F]" />
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                Editorial Articles ({articles.length})
              </h2>
            </div>
            <ul className="divide-y divide-[#E6DDD0]">
              {articles.map((art) => {
                const isSelected = !creatingNew && activeArticle?.id === art.id;
                return (
                  <li key={art.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingNew(false);
                        setSelectedId(art.id);
                        hydrateEditor(art);
                        setErrorMsg(null);
                        setNoticeMsg(null);
                      }}
                      className={`w-full px-4 py-3.5 text-left transition-colors cursor-pointer space-y-1.5 ${
                        isSelected
                          ? 'bg-[#F9F0EC] border-l-2 border-[#7C2D12]'
                          : 'bg-white hover:bg-[#FAF7F2]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-[#9A6B2F]">
                          Rev #{art.currentRevisionNumber}
                        </span>
                        <StatusIndicator
                          tone={articleStatusTone(art.status)}
                          label={art.status}
                        />
                      </div>
                      <p className="text-sm font-medium text-[#1C1714] line-clamp-2">{art.title}</p>
                      <p className="font-mono text-[11px] text-[#786B60] truncate">
                        /journal/{art.slug}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Right Structured JSON Editor & Revision Rollback */}
          <div className="xl:col-span-8 space-y-6">
            <form
              onSubmit={handleSave}
              className="border border-[#DFD6C7] bg-white p-6 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6DDD0] pb-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9A6B2F]">
                    {creatingNew
                      ? 'New Editorial Draft'
                      : `Editing Revision #${activeArticle?.currentRevisionNumber ?? 1}`}
                  </p>
                  <h2 className="mt-0.5 font-display text-2xl font-semibold text-[#1C1714]">
                    {creatingNew ? 'Create Journal Article' : activeArticle?.title}
                  </h2>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPreviewMode(false)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border cursor-pointer ${
                      !previewMode
                        ? 'border-[#7C2D12] bg-[#F9F0EC] text-[#7C2D12]'
                        : 'border-[#DFD6C7] bg-white text-[#5A4F47]'
                    }`}
                  >
                    <PenSquare className="h-3.5 w-3.5" />
                    <span>Edit Blocks</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode(true)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border cursor-pointer ${
                      previewMode
                        ? 'border-[#7C2D12] bg-[#F9F0EC] text-[#7C2D12]'
                        : 'border-[#DFD6C7] bg-white text-[#5A4F47]'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Safe Preview</span>
                  </button>
                </div>
              </div>

              {previewMode ? (
                <div className="border border-[#E6DDD0] bg-[#FAF7F2] p-6 space-y-4">
                  <div className="border-b border-[#DFD6C7] pb-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9A6B2F]">
                      {formatCmsCategoryLabel(category)}
                    </p>
                    <h3 className="mt-1 font-display text-3xl font-semibold text-[#1C1714]">
                      {title || 'Untitled Article'}
                    </h3>
                    {subtitle && <p className="mt-1 text-sm text-[#5A4F47]">{subtitle}</p>}
                  </div>
                  <CmsDocumentRenderer doc={previewDoc} />
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="cms-article-title"
                        className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]"
                      >
                        Title
                      </label>
                      <input
                        id="cms-article-title"
                        type="text"
                        required
                        minLength={4}
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF7F2] px-3 py-2 text-sm text-[#1C1714] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="cms-article-slug"
                        className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]"
                      >
                        Canonical Slug
                      </label>
                      <input
                        id="cms-article-slug"
                        type="text"
                        required
                        disabled={!creatingNew}
                        value={slug}
                        onChange={(e) => setSlug(e.target.value)}
                        placeholder="e.g. evening-sandhya-aarti-guide"
                        className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF7F2] px-3 py-2 font-mono text-xs text-[#1C1714] disabled:opacity-60 focus:border-[#7C2D12] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label
                        htmlFor="cms-article-category"
                        className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]"
                      >
                        Category
                      </label>
                      <select
                        id="cms-article-category"
                        value={category}
                        onChange={(e) => setCategory(e.target.value as CmsArticleCategory)}
                        className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF7F2] px-3 py-2 text-xs text-[#1C1714]"
                      >
                        {CMS_ARTICLE_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {formatCmsCategoryLabel(cat)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="cms-article-status"
                        className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]"
                      >
                        Publish Status
                      </label>
                      <select
                        id="cms-article-status"
                        value={status}
                        onChange={(e) => setStatus(e.target.value as CmsArticleStatus)}
                        className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF7F2] px-3 py-2 text-xs text-[#1C1714]"
                      >
                        {CMS_ARTICLE_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="cms-article-schedule"
                        className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]"
                      >
                        Scheduled Publish (Optional)
                      </label>
                      <input
                        id="cms-article-schedule"
                        type="datetime-local"
                        disabled={status !== 'scheduled'}
                        value={scheduledPublishAt}
                        onChange={(e) => setScheduledPublishAt(e.target.value)}
                        className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF7F2] px-3 py-2 font-mono text-xs text-[#1C1714] disabled:opacity-50"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="cms-article-excerpt"
                      className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]"
                    >
                      Excerpt (Meta Summary)
                    </label>
                    <input
                      id="cms-article-excerpt"
                      type="text"
                      required
                      minLength={10}
                      value={excerpt}
                      onChange={(e) => setExcerpt(e.target.value)}
                      className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF7F2] px-3 py-2 text-sm text-[#1C1714] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="cms-article-body"
                        className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]"
                      >
                        Structured Content Blocks (## Heading, - Bullet, &gt; Quote)
                      </label>
                      <span className="font-mono text-[10px] text-[#2D5A3D]">
                        Stored as Sanitized JSON ({previewDoc.blocks.length} blocks)
                      </span>
                    </div>
                    <textarea
                      id="cms-article-body"
                      required
                      rows={9}
                      value={editorialText}
                      onChange={(e) => setEditorialText(e.target.value)}
                      className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF7F2] px-3 py-2.5 font-mono text-xs leading-relaxed text-[#1C1714] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
                    />
                  </div>

                  {!creatingNew && (
                    <div>
                      <label
                        htmlFor="cms-change-summary"
                        className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]"
                      >
                        Revision Change Summary (Audit Log)
                      </label>
                      <input
                        id="cms-change-summary"
                        type="text"
                        required
                        minLength={3}
                        value={changeSummary}
                        onChange={(e) => setChangeSummary(e.target.value)}
                        className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF7F2] px-3 py-2 text-xs text-[#1C1714]"
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end border-t border-[#E6DDD0] pt-4">
                <Button type="submit" variant="primary" size="sm" disabled={saving}>
                  <Save className="h-3.5 w-3.5" />
                  <span>
                    {saving
                      ? 'Saving...'
                      : creatingNew
                        ? 'Create Article'
                        : 'Save New Revision'}
                  </span>
                </Button>
              </div>
            </form>

            {/* Revision History & 1-Click Rollback */}
            {!creatingNew && activeArticle?.revisions && activeArticle.revisions.length > 0 && (
              <section className="border border-[#DFD6C7] bg-white p-6 space-y-4">
                <div className="flex items-center gap-2 border-b border-[#E6DDD0] pb-3">
                  <History className="h-4 w-4 text-[#9A6B2F]" />
                  <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1C1714]">
                    Immutable Revision Snapshots ({activeArticle.revisions.length})
                  </h3>
                </div>
                <ul className="divide-y divide-[#E6DDD0]">
                  {activeArticle.revisions.map((rev) => {
                    const isCurrent = rev.revisionNumber === activeArticle.currentRevisionNumber;
                    return (
                      <li
                        key={rev.id}
                        className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-[#1C1714]">
                              Revision #{rev.revisionNumber}
                            </span>
                            {isCurrent && <StatusIndicator tone="nominal" label="Active" />}
                            <span className="font-mono text-[11px] text-[#786B60]">
                              {rev.createdAt.slice(0, 16).replace('T', ' ')}
                            </span>
                          </div>
                          <p className="text-[#5A4F47]">{rev.changeSummary}</p>
                        </div>
                        {!isCurrent && (
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={rollingBackRev === rev.revisionNumber}
                            onClick={() => void handleRollback(rev.revisionNumber)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>
                              {rollingBackRev === rev.revisionNumber
                                ? 'Restoring...'
                                : `Rollback to #${rev.revisionNumber}`}
                            </span>
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
