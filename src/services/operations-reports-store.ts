/**
 * Stage 12 — Live Operations Overview Aggregator, Delayed Backorder 1-Click Notice,
 * and Async CSV Accounting Reports Private Vault Store.
 */

import crypto from 'node:crypto';
import type { EventPipelineStore } from '../adapters/kafka-qstash-pipeline.ts';
import { getMediaAdaptersFromEnv, isB2Configured } from '../adapters/media-adapters.ts';
import { getIstDayKey } from '../domain/ai-guide.ts';
import {
  ASYNC_REPORT_TYPES,
  buildGstSummaryCsv,
  buildInventoryValuationCsv,
  buildLaunchReadinessChecklist,
  buildOrderFulfilmentCsv,
  REPORT_CATALOG,
  type AsyncReportType,
  type LaunchReadinessCheckItem,
} from '../domain/operations-reports.ts';
import type { ApiErrorCode } from '../lib/api-response.ts';
import { isDatabaseConfigured, type AppEnv } from '../lib/env.ts';
import type { AiGuideStore } from './ai-guide-store.ts';
import type { CatalogStore } from './catalog-store.ts';
import type {
  BackorderQueueRecord,
  CommerceStore,
  InventoryUnitOverview,
} from './commerce-store.ts';
import type { CmsSeoStore } from './cms-seo-store.ts';
import type { OrderDto, OrderStore } from './order-store.ts';
import type { SupportReviewStore } from './support-review-store.ts';

export class OperationsReportsError extends Error {
  public readonly statusCode: number;
  public readonly code: ApiErrorCode;
  public readonly details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: ApiErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'OperationsReportsError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export type ExportJobStatus = 'queued' | 'processing' | 'ready' | 'failed';

export interface AsyncExportJobDto {
  id: string;
  reportType: AsyncReportType;
  reportTitle: string;
  status: ExportJobStatus;
  rowCount: number;
  fileName: string;
  storageObjectKey: string;
  storageMode: 'b2_private_presigned' | 'local_private_vault';
  contentSha256: string | null;
  byteSize: number;
  requestedByUserId: string | null;
  downloadCount: number;
  lastDownloadedAt: string | null;
  errorMessage: string | null;
  completedAt: string | null;
  createdAt: string;
}

interface InternalExportJob extends AsyncExportJobDto {
  csvContent: string | null;
}

export interface LiveOperationsOverviewDto {
  dayKeyIst: string;
  generatedAt: string;
  kpis: {
    totalOrders: number;
    todayOrdersCount: number;
    grossOrderVolumeMinor: number;
    openBackorderCount: number;
    overdueBackorderCount: number;
    lowStockSkuCount: number;
    openLateSuccessExceptions: number;
    openSupportTickets: number;
    highPriorityTickets: number;
    pendingReviewsCount: number;
    dlqOpenCount: number;
    gstEnabled: boolean;
    gstin: string | null;
    aiEnabled: boolean;
    aiSpentTodayMinor: number;
    aiDailyBudgetMinor: number;
  };
  catalogSummary: {
    activeCategories: number;
    draftCategories: number;
    activeProducts: number;
    draftProducts: number;
    sellableUnits: number;
    activeBundles: number;
    activeCollections: number;
    draftCollections: number;
    publishedArticles: number;
    activeRedirects: number;
  };
  delayedBackorders: BackorderQueueRecord[];
  openBackorders: BackorderQueueRecord[];
  lowStockUnits: InventoryUnitOverview[];
  recentOrders: Array<{
    orderNumber: string;
    status: string;
    paymentMethod: string;
    paymentStatus: string;
    isGiftOrder: boolean;
    payableMinor: number;
    estimatedDispatchDateIst: string;
    createdAt: string;
  }>;
  readinessChecklist: LaunchReadinessCheckItem[];
  readinessScore: {
    passed: number;
    attention: number;
    total: number;
  };
}

export interface OperationsReportsDeps {
  catalogStore: CatalogStore;
  commerceStore: CommerceStore;
  orderStore: OrderStore;
  supportReviewStore: SupportReviewStore;
  eventPipeline: EventPipelineStore;
  cmsSeoStore: CmsSeoStore;
  aiGuideStore: AiGuideStore;
  env: AppEnv;
}

export class OperationsReportsStore {
  private readonly exportJobs = new Map<string, InternalExportJob>();

  private readonly deps: OperationsReportsDeps;

  constructor(deps: OperationsReportsDeps) {
    this.deps = deps;
  }

  // ==========================================================================
  // 1. Live Operations Overview (Strictly Real Data — Zero Fabricated KPIs)
  // ==========================================================================

  public getLiveOperationsOverview(now: Date = new Date()): LiveOperationsOverviewDto {
    const dayKeyIst = getIstDayKey(now);
    const catalog = this.deps.catalogStore.getAdminOverview();
    const inventory = this.deps.commerceStore.getInventoryOverview(now);
    const orders = this.deps.orderStore.listAdminOrders();
    const recon = this.deps.orderStore.getPaymentsReconOverview();
    const gst = this.deps.orderStore.getGstOverview();
    const tickets = this.deps.supportReviewStore.listAdminTickets();
    const reviews = this.deps.supportReviewStore.listAdminReviews();
    const pipeline = this.deps.eventPipeline.getPipelineOverview();
    const articles = this.deps.cmsSeoStore.listAdminArticles();
    const redirects = this.deps.cmsSeoStore.listRedirects();
    const aiSnapshot = this.deps.aiGuideStore.getAdminGovernanceSnapshot(now);

    const todayOrders = orders.filter((o) => getIstDayKey(new Date(o.createdAt)) === dayKeyIst);
    const grossOrderVolumeMinor = orders
      .filter((o) => o.status !== 'expired' && o.status !== 'refunded')
      .reduce((sum, o) => sum + o.payableMinor, 0);

    const openLateSuccessExceptions = recon.exceptions.filter((e) => e.status === 'open').length;
    const activeSellableUnitIds = new Set(
      catalog.sellableUnits.filter((u) => u.active).map((u) => u.id),
    );
    const lowStockUnits = inventory.units.filter(
      (u) => u.isLowStock && activeSellableUnitIds.has(u.sellableUnitId),
    );

    const activeCategories = catalog.categories.filter((c) => c.status === 'active').length;
    const draftCategories = catalog.categories.filter((c) => c.status === 'draft').length;
    const activeProducts = catalog.products.filter(
      (p) => p.status === 'active' && p.categoryStatus === 'active',
    ).length;
    const draftProducts = catalog.products.length - activeProducts;
    const activeBundles = catalog.bundles.filter((b) => b.status === 'active').length;
    const activeCollections = catalog.collections.filter((c) => c.status === 'active').length;
    const draftCollections = catalog.collections.filter((c) => c.status === 'draft').length;

    const { b2 } = getMediaAdaptersFromEnv(this.deps.env);
    const latestEval = aiSnapshot.latestEvalRun;

    const readinessChecklist = buildLaunchReadinessChecklist({
      activeCategoryCount: activeCategories,
      draftCategoryCount: draftCategories,
      activeProductCount: activeProducts,
      gstEnabled: gst.profile.gstEnabled,
      gstin: gst.profile.gstin,
      overdueBackorderCount: inventory.summary.overdueBackorderCount,
      openLateSuccessExceptions,
      dlqOpenCount: pipeline.counts.dlqOpen,
      aiEnabled: aiSnapshot.config.aiEnabled,
      aiEvalRunPresent: Boolean(latestEval),
      aiEvalPassedAll: Boolean(latestEval && latestEval.failedCases === 0 && latestEval.totalCases > 0),
      databaseConfigured: isDatabaseConfigured(this.deps.env),
      redisConfigured: Boolean(
        this.deps.env.UPSTASH_REDIS_REST_URL && this.deps.env.UPSTASH_REDIS_REST_TOKEN,
      ),
      paymentProvider: this.deps.env.PAYMENT_PROVIDER,
      smsProvider: this.deps.env.SMS_PROVIDER,
      privateStorageConfigured: isB2Configured(b2),
    });

    const passed = readinessChecklist.filter((c) => c.status === 'pass').length;
    const attention = readinessChecklist.length - passed;

    return {
      dayKeyIst,
      generatedAt: now.toISOString(),
      kpis: {
        totalOrders: orders.length,
        todayOrdersCount: todayOrders.length,
        grossOrderVolumeMinor,
        openBackorderCount: inventory.summary.openBackorderCount,
        overdueBackorderCount: inventory.summary.overdueBackorderCount,
        lowStockSkuCount: lowStockUnits.length,
        openLateSuccessExceptions,
        openSupportTickets: tickets.summary.open,
        highPriorityTickets: tickets.summary.highPriorityOpen,
        pendingReviewsCount: reviews.summary.pendingModeration,
        dlqOpenCount: pipeline.counts.dlqOpen,
        gstEnabled: gst.profile.gstEnabled,
        gstin: gst.profile.gstin,
        aiEnabled: aiSnapshot.config.aiEnabled,
        aiSpentTodayMinor: aiSnapshot.spentTodayMinor,
        aiDailyBudgetMinor: aiSnapshot.config.dailyBudgetMinor,
      },
      catalogSummary: {
        activeCategories,
        draftCategories,
        activeProducts,
        draftProducts,
        sellableUnits: catalog.sellableUnits.length,
        activeBundles,
        activeCollections,
        draftCollections,
        publishedArticles: articles.summary.published,
        activeRedirects: redirects.filter((r) => r.isActive).length,
      },
      delayedBackorders: inventory.delayedBackorders,
      openBackorders: inventory.backorders.filter((b) => b.status === 'open'),
      lowStockUnits,
      recentOrders: orders.slice(0, 8).map((o) => ({
        orderNumber: o.orderNumber,
        status: o.status,
        paymentMethod: o.paymentMethod,
        paymentStatus: o.paymentStatus,
        isGiftOrder: o.isGiftOrder,
        payableMinor: o.payableMinor,
        estimatedDispatchDateIst: o.estimatedDispatchDateIst,
        createdAt: o.createdAt,
      })),
      readinessChecklist,
      readinessScore: {
        passed,
        attention,
        total: readinessChecklist.length,
      },
    };
  }

  // ==========================================================================
  // 2. 1-Click Honest Delay Notice for Delayed Backorders
  // ==========================================================================

  public sendDelayedBackorderHonestNotice(params: {
    backorderId: string;
    actorId: string;
    correlationId?: string;
    now?: Date;
  }): BackorderQueueRecord {
    const now = params.now ?? new Date();
    const updated = this.deps.commerceStore.recordBackorderDelayNotice(
      params.backorderId,
      now,
    );

    // Emit strictly zero-PII notification event to Kafka outbox (no customer names/phones/emails)
    this.deps.eventPipeline.enqueueOutboxEvent({
      topic: 'commerce.notifications',
      eventType: 'backorder.delay_notice_sent',
      partitionKey: updated.orderRef,
      correlationId: params.correlationId,
      payload: {
        backorderId: updated.id,
        orderRef: updated.orderRef,
        sku: updated.sku,
        promisedRestockDateIst: updated.promisedRestockDateIst,
        remainingNeededQty: updated.remainingNeededQty,
        actorId: params.actorId,
      },
      now,
    });
    void this.deps.eventPipeline.publishPendingOutbox(now);

    return updated;
  }

  // ==========================================================================
  // 3. Async CSV Accounting Reports (Non-blocking Queue + Formula Sanitization)
  // ==========================================================================

  public listReportCatalog() {
    return ASYNC_REPORT_TYPES.map((t) => REPORT_CATALOG[t]);
  }

  public enqueueAsyncExport(params: {
    reportType: AsyncReportType;
    requestedByUserId: string;
    now?: Date;
  }): AsyncExportJobDto {
    if (!ASYNC_REPORT_TYPES.includes(params.reportType)) {
      throw new OperationsReportsError(
        400,
        'VALIDATION_ERROR',
        `Unsupported report type "${params.reportType}".`,
      );
    }

    const now = params.now ?? new Date();
    const meta = REPORT_CATALOG[params.reportType];
    const id = crypto.randomUUID();
    const dayKey = getIstDayKey(now);
    const fileName = `${meta.filePrefix}-${dayKey}-${id.slice(0, 8)}.csv`;
    const { b2 } = getMediaAdaptersFromEnv(this.deps.env);
    const storageMode = isB2Configured(b2) ? 'b2_private_presigned' : 'local_private_vault';
    const storageObjectKey = `exports/${params.reportType}/${fileName}`;

    const job: InternalExportJob = {
      id,
      reportType: params.reportType,
      reportTitle: meta.title,
      status: 'queued',
      rowCount: 0,
      fileName,
      storageObjectKey,
      storageMode,
      contentSha256: null,
      byteSize: 0,
      requestedByUserId: params.requestedByUserId,
      downloadCount: 0,
      lastDownloadedAt: null,
      errorMessage: null,
      completedAt: null,
      createdAt: now.toISOString(),
      csvContent: null,
    };

    this.exportJobs.set(id, job);

    // Execute generation asynchronously off the current request turn
    setImmediate(() => {
      this.processExportJob(id);
    });

    return this.serializeJob(job);
  }

  private processExportJob(jobId: string): void {
    const job = this.exportJobs.get(jobId);
    if (!job || job.status !== 'queued') return;

    job.status = 'processing';
    try {
      const built = this.generateReportCsv(job.reportType);
      job.csvContent = built.csvText;
      job.contentSha256 = built.sha256;
      job.byteSize = built.byteSize;
      job.rowCount = built.rowCount;
      job.status = 'ready';
      job.completedAt = new Date().toISOString();
    } catch (err) {
      job.status = 'failed';
      job.errorMessage = err instanceof Error ? err.message : 'Export worker failed.';
    }
  }

  private generateReportCsv(reportType: AsyncReportType) {
    if (reportType === 'gst_summary') {
      const gst = this.deps.orderStore.getGstOverview();
      const orders = this.deps.orderStore.listAdminOrders();
      const ordersByNumber = new Map<string, OrderDto>(
        orders.map((o) => [o.orderNumber, o]),
      );
      return buildGstSummaryCsv({
        documents: gst.documents,
        ordersByNumber,
      });
    }

    if (reportType === 'inventory_valuation') {
      const inventory = this.deps.commerceStore.getInventoryOverview();
      return buildInventoryValuationCsv(inventory.units);
    }

    const orders = this.deps.orderStore.listAdminOrders();
    return buildOrderFulfilmentCsv(orders);
  }

  public listExportJobs(): AsyncExportJobDto[] {
    return Array.from(this.exportJobs.values())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((job) => this.serializeJob(job));
  }

  public getExportJob(jobId: string): AsyncExportJobDto | null {
    const job = this.exportJobs.get(jobId);
    return job ? this.serializeJob(job) : null;
  }

  public downloadExportJob(
    jobId: string,
    now: Date = new Date(),
  ): {
    job: AsyncExportJobDto;
    fileName: string;
    csvText: string;
    sha256: string;
  } {
    const job = this.exportJobs.get(jobId);
    if (!job) {
      throw new OperationsReportsError(404, 'NOT_FOUND', 'Export job not found.');
    }
    if (job.status !== 'ready' || job.csvContent === null || !job.contentSha256) {
      throw new OperationsReportsError(
        409,
        'CONFLICT',
        `Export job is currently "${job.status}" and not ready for download yet.`,
      );
    }

    job.downloadCount += 1;
    job.lastDownloadedAt = now.toISOString();

    return {
      job: this.serializeJob(job),
      fileName: job.fileName,
      csvText: job.csvContent,
      sha256: job.contentSha256,
    };
  }

  private serializeJob(job: InternalExportJob): AsyncExportJobDto {
    const { csvContent: _omit, ...dto } = job;
    return { ...dto };
  }
}
