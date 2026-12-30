import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.ts';
import {
  canTransitionSheetStatus,
  csvCell,
  eventForTransition,
  isValidSheetStatus,
  type SheetStatus,
} from '../lib/sheetRules.ts';
import { auditService } from './auditService.ts';
import type { PublicUserDTO } from './authService.ts';

export interface SheetSummaryDTO {
  id: string;
  sheetCode: string;
  name: string;
  createdById: string | null;
  createdByName: string;
  creatorRole: string;
  templateName: string;
  templateVersion: string;
  status: string;
  previousStatus: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  submittedRows: number;
  correctedRows: number;
  linkedLeadsCount: number;
  description: string;
  archivedAt: string | null;
  archivedReason: string;
  createdAt: string;
  updatedAt: string;
}

export interface SheetLinkedLeadDTO {
  refId: string;
  leadId: string;
  leadToken: string;
  name: string;
  institute: string;
  status: string;
  owner: string;
  isArchived: boolean;
  sheetRefId: string;
  source: string;
  importedAt: string;
}

export interface SheetHistoryEventDTO {
  id: string;
  sheetId: string;
  event: string;
  fromStatus: string;
  toStatus: string;
  actorUserId: string | null;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  note: string;
  createdAt: string;
}

export interface SheetDetailDTO extends SheetSummaryDTO {
  linkedLeads: SheetLinkedLeadDTO[];
  history: SheetHistoryEventDTO[];
}

export interface SheetOverviewDTO {
  total: number;
  draft: number;
  submitted: number;
  underReview: number;
  correctionRequested: number;
  approved: number;
  archived: number;
  byStatus: Record<SheetStatus, number>;
  recentSheets: SheetSummaryDTO[];
  filterOptions: {
    creators: string[];
    roles: string[];
    templates: string[];
  };
}

export interface SheetListFilters {
  q?: string;
  createdBy?: string;
  role?: string;
  template?: string;
  status?: string;
  createdFrom?: string;
  createdTo?: string;
  updatedFrom?: string;
  updatedTo?: string;
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
}

const SORTABLE_FIELDS = new Set([
  'createdAt',
  'updatedAt',
  'name',
  'sheetCode',
  'totalRows',
  'status',
]);

function toSummaryDTO(row: {
  id: string;
  sheetCode: string;
  name: string;
  createdById: string | null;
  createdByName: string;
  creatorRole: string;
  templateName: string;
  templateVersion: string;
  status: string;
  previousStatus: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  submittedRows: number;
  correctedRows: number;
  description: string;
  archivedAt: Date | null;
  archivedReason: string;
  createdAt: Date;
  updatedAt: Date;
  _count?: { sheetReferences: number };
}): SheetSummaryDTO {
  return {
    id: row.id,
    sheetCode: row.sheetCode,
    name: row.name,
    createdById: row.createdById,
    createdByName: row.createdByName,
    creatorRole: row.creatorRole,
    templateName: row.templateName,
    templateVersion: row.templateVersion,
    status: row.status,
    previousStatus: row.previousStatus,
    totalRows: row.totalRows,
    validRows: row.validRows,
    invalidRows: row.invalidRows,
    submittedRows: row.submittedRows,
    correctedRows: row.correctedRows,
    linkedLeadsCount: row._count?.sheetReferences ?? 0,
    description: row.description,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    archivedReason: row.archivedReason || '',
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function parseDateBound(raw: string | undefined, endOfDay: boolean): Date | undefined {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return undefined;
  const iso = endOfDay ? `${raw}T23:59:59.999Z` : `${raw}T00:00:00.000Z`;
  const d = new Date(iso);
  return isNaN(d.getTime()) ? undefined : d;
}

function buildWhere(filters: SheetListFilters): Prisma.SheetWhereInput {
  const where: Prisma.SheetWhereInput = {};
  const andConditions: Prisma.SheetWhereInput[] = [];

  if (filters.q?.trim()) {
    const q = filters.q.trim();
    andConditions.push({
      OR: [
        { sheetCode: { contains: q } },
        { name: { contains: q } },
        { createdByName: { contains: q } },
      ],
    });
  }

  if (filters.createdBy?.trim()) {
    const creator = filters.createdBy.trim();
    andConditions.push({
      OR: [{ createdByName: creator }, { createdById: creator }],
    });
  }

  if (filters.role?.trim()) {
    where.creatorRole = filters.role.trim();
  }

  if (filters.template?.trim()) {
    where.templateName =
      filters.template.trim() === '__none' ? '' : filters.template.trim();
  }

  if (filters.status?.trim()) {
    const s = filters.status.trim();
    if (s === 'submitted_group') {
      where.status = { in: ['submitted', 'awaiting_review'] };
    } else if (isValidSheetStatus(s)) {
      where.status = s;
    }
  }

  const createdFrom = parseDateBound(filters.createdFrom, false);
  const createdTo = parseDateBound(filters.createdTo, true);
  if (createdFrom || createdTo) {
    where.createdAt = {
      ...(createdFrom ? { gte: createdFrom } : {}),
      ...(createdTo ? { lte: createdTo } : {}),
    };
  }

  const updatedFrom = parseDateBound(filters.updatedFrom, false);
  const updatedTo = parseDateBound(filters.updatedTo, true);
  if (updatedFrom || updatedTo) {
    where.updatedAt = {
      ...(updatedFrom ? { gte: updatedFrom } : {}),
      ...(updatedTo ? { lte: updatedTo } : {}),
    };
  }

  if (andConditions.length > 0) {
    where.AND = andConditions;
  }

  return where;
}

export const sheetService = {
  async getOverview(): Promise<SheetOverviewDTO> {
    const [grouped, recentRows, metaRows] = await Promise.all([
      prisma.sheet.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      prisma.sheet.findMany({
        take: 6,
        orderBy: { updatedAt: 'desc' },
        include: { _count: { select: { sheetReferences: true } } },
      }),
      prisma.sheet.findMany({
        select: { createdByName: true, creatorRole: true, templateName: true },
      }),
    ]);

    const byStatus: Record<SheetStatus, number> = {
      draft: 0,
      submitted: 0,
      awaiting_review: 0,
      correction_requested: 0,
      under_review: 0,
      approved: 0,
      archived: 0,
    };

    let total = 0;
    for (const row of grouped) {
      const count = row._count._all;
      total += count;
      if (isValidSheetStatus(row.status)) {
        byStatus[row.status] = count;
      }
    }

    const creators = [...new Set(metaRows.map((r) => r.createdByName).filter(Boolean))].sort();
    const roles = [...new Set(metaRows.map((r) => r.creatorRole).filter(Boolean))].sort();
    const templates = [...new Set(metaRows.map((r) => r.templateName).filter(Boolean))].sort();

    return {
      total,
      draft: byStatus.draft,
      // Mutually exclusive: Submitted card groups submitted + awaiting_review so cards sum to total
      submitted: byStatus.submitted + byStatus.awaiting_review,
      underReview: byStatus.under_review,
      correctionRequested: byStatus.correction_requested,
      approved: byStatus.approved,
      archived: byStatus.archived,
      byStatus,
      recentSheets: recentRows.map(toSummaryDTO),
      filterOptions: { creators, roles, templates },
    };
  },

  async listSheets(filters: SheetListFilters): Promise<{
    sheets: SheetSummaryDTO[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  }> {
    const pageSize = Math.min(Math.max(Number(filters.pageSize) || 20, 1), 100);
    const page = Math.max(Number(filters.page) || 1, 1);
    const sortBy = SORTABLE_FIELDS.has(filters.sortBy || '') ? filters.sortBy! : 'updatedAt';
    const sortDir: 'asc' | 'desc' = filters.sortDir === 'asc' ? 'asc' : 'desc';
    const where = buildWhere(filters);

    const [total, rows] = await Promise.all([
      prisma.sheet.count({ where }),
      prisma.sheet.findMany({
        where,
        orderBy: { [sortBy]: sortDir },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { _count: { select: { sheetReferences: true } } },
      }),
    ]);

    return {
      sheets: rows.map(toSummaryDTO),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  },

  async getSheetDetail(id: string): Promise<SheetDetailDTO | null> {
    const row = await prisma.sheet.findUnique({
      where: { id },
      include: {
        _count: { select: { sheetReferences: true } },
        sheetReferences: {
          orderBy: { importedAt: 'desc' },
          include: {
            lead: {
              select: {
                id: true,
                token: true,
                name: true,
                institute: true,
                status: true,
                owner: true,
                isArchived: true,
              },
            },
          },
        },
        history: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!row) return null;

    return {
      ...toSummaryDTO(row),
      linkedLeads: row.sheetReferences.map((sr) => ({
        refId: sr.id,
        leadId: sr.lead.id,
        leadToken: sr.lead.token || '',
        name: sr.lead.name,
        institute: sr.lead.institute,
        status: sr.lead.status,
        owner: sr.lead.owner,
        isArchived: sr.lead.isArchived,
        sheetRefId: sr.sheetRefId,
        source: sr.source,
        importedAt: sr.importedAt.toISOString(),
      })),
      history: row.history.map((h) => ({
        id: h.id,
        sheetId: h.sheetId,
        event: h.event,
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        actorUserId: h.actorUserId,
        actorName: h.actorName,
        actorEmail: h.actorEmail,
        actorRole: h.actorRole,
        note: h.note,
        createdAt: h.createdAt.toISOString(),
      })),
    };
  },

  async transitionStatus(
    id: string,
    toStatus: SheetStatus,
    note: string,
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<SheetDetailDTO> {
    const existing = await prisma.sheet.findUnique({ where: { id } });
    if (!existing) {
      throw Object.assign(new Error('Sheet not found.'), { status: 404 });
    }
    if (!canTransitionSheetStatus(existing.status, toStatus)) {
      throw Object.assign(
        new Error(`Invalid status transition from "${existing.status}" to "${toStatus}".`),
        { status: 409 },
      );
    }

    const eventType = eventForTransition(existing.status, toStatus);
    const trimmedNote = note.trim();

    await prisma.$transaction([
      prisma.sheet.update({
        where: { id },
        data: {
          status: toStatus,
          previousStatus: existing.status,
          ...(toStatus === 'archived'
            ? {
                archivedAt: new Date(),
                archivedById: actor.id,
                archivedReason: trimmedNote,
              }
            : {}),
        },
      }),
      prisma.sheetHistoryEvent.create({
        data: {
          sheetId: id,
          event: eventType,
          fromStatus: existing.status,
          toStatus,
          actorUserId: actor.id,
          actorName: actor.name,
          actorEmail: actor.email,
          actorRole: actor.role,
          note: trimmedNote,
        },
      }),
    ]);

    await auditService.log({
      event: 'sheet_or_template_changed',
      module: 'sheets',
      recordId: id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      previousValue: { sheetCode: existing.sheetCode, status: existing.status },
      newValue: { sheetCode: existing.sheetCode, status: toStatus, historyEvent: eventType },
      reason: trimmedNote,
      ipAddress,
    });

    const detail = await this.getSheetDetail(id);
    return detail!;
  },

  async archiveSheet(
    id: string,
    reason: string,
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<SheetDetailDTO> {
    return this.transitionStatus(id, 'archived', reason, actor, ipAddress);
  },

  async buildDownloadCsv(
    id: string,
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<{ filename: string; csv: string }> {
    const detail = await this.getSheetDetail(id);
    if (!detail) {
      throw Object.assign(new Error('Sheet not found.'), { status: 404 });
    }

    const header = [
      'Sheet ID',
      'Sheet Name',
      'Sheet Status',
      'Template',
      'Template Version',
      'Central Lead ID',
      'Lead Token',
      'Lead Name',
      'Institute',
      'Lead Status',
      'Owner',
      'Sheet Row Ref',
      'Source',
      'Imported At',
    ];

    const lines: string[] = [header.map(csvCell).join(',')];

    if (detail.linkedLeads.length === 0) {
      lines.push(
        [
          detail.sheetCode,
          detail.name,
          detail.status,
          detail.templateName,
          detail.templateVersion,
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
        ]
          .map(csvCell)
          .join(','),
      );
    } else {
      for (const l of detail.linkedLeads) {
        lines.push(
          [
            detail.sheetCode,
            detail.name,
            detail.status,
            detail.templateName,
            detail.templateVersion,
            l.leadId,
            l.leadToken,
            l.name,
            l.institute,
            l.status,
            l.owner,
            l.sheetRefId,
            l.source,
            l.importedAt,
          ]
            .map(csvCell)
            .join(','),
        );
      }
    }

    await auditService.log({
      event: 'export_generated',
      module: 'exports',
      recordId: detail.id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      newValue: {
        exportType: 'sheet',
        sheetCode: detail.sheetCode,
        linkedLeadRows: detail.linkedLeads.length,
        format: 'csv',
      },
      ipAddress,
    });

    const safeCode = detail.sheetCode.replace(/[^A-Za-z0-9_-]/g, '');
    return {
      filename: `${safeCode || 'sheet'}_export.csv`,
      csv: lines.join('\r\n'),
    };
  },
};
