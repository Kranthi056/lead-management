import type { Activity, Lead, LeadSheetReference } from '@prisma/client';
import { prisma } from '../lib/prisma.ts';
import { institutionService } from '../services/institutionService.ts';

export interface LeadWithActivities extends Lead {
  activities: Activity[];
  sheetReferences: LeadSheetReference[];
}

export interface LeadSheetReferenceDTO {
  id: string;
  leadId: string;
  sheetName: string;
  sheetRefId: string;
  source: string;
  importedById: string | null;
  importedAt: string;
}

export interface LeadDTO {
  id: string;
  token: string;
  name: string;
  phone: string;
  email: string;
  workEmail: string;
  institute: string;
  institutionId: string | null;
  designation: string;
  city: string;
  state: string;
  source: string;
  campaign: string;
  campaignId: string | null;
  product: string;
  owner: string;
  status: string;
  enquiryDate: string;
  nextFollowUp: string;
  value: string;
  lastContact: string;
  approvalStatus: string;
  reviewedById: string | null;
  reviewedAt: string | null;
  reviewNote: string;
  isArchived: boolean;
  archivedAt: string | null;
  archivedReason: string;
  createdAt: string;
  updatedAt: string;
  notes: Array<{
    id?: string;
    at: string;
    by: string;
    ch: string;
    st?: string;
    text: string;
  }>;
  sheetReferences: LeadSheetReferenceDTO[];
}

export function toLeadDTO(lead: LeadWithActivities): LeadDTO {
  return {
    id: lead.id,
    token: lead.token ?? '',
    name: lead.name,
    phone: lead.phone,
    email: lead.email,
    workEmail: lead.workEmail,
    institute: lead.institute,
    institutionId: lead.institutionId ?? null,
    designation: lead.designation,
    city: lead.city,
    state: lead.state,
    source: lead.source,
    campaign: lead.campaign,
    campaignId: lead.campaignId ?? null,
    product: lead.product,
    owner: lead.owner,
    status: lead.status,
    enquiryDate: lead.enquiryDate,
    nextFollowUp: lead.nextFollowUp,
    value: lead.value,
    lastContact: lead.lastContact,
    approvalStatus: lead.approvalStatus || 'approved',
    reviewedById: lead.reviewedById ?? null,
    reviewedAt: lead.reviewedAt ? lead.reviewedAt.toISOString() : null,
    reviewNote: lead.reviewNote || '',
    isArchived: Boolean(lead.isArchived),
    archivedAt: lead.archivedAt ? lead.archivedAt.toISOString() : null,
    archivedReason: lead.archivedReason || '',
    createdAt: lead.createdAt.toISOString(),
    updatedAt: lead.updatedAt.toISOString(),
    notes: lead.activities.map((a) => ({
      id: a.id,
      at: a.at,
      by: a.by,
      ch: a.ch,
      ...(a.st ? { st: a.st } : {}),
      text: a.text,
    })),
    sheetReferences: (lead.sheetReferences || []).map((sr) => ({
      id: sr.id,
      leadId: sr.leadId,
      sheetName: sr.sheetName,
      sheetRefId: sr.sheetRefId,
      source: sr.source,
      importedById: sr.importedById ?? null,
      importedAt: sr.importedAt.toISOString(),
    })),
  };
}

const LEAD_INCLUDE = {
  activities: {
    orderBy: [{ at: 'asc' as const }, { createdAt: 'asc' as const }],
  },
  sheetReferences: {
    orderBy: { importedAt: 'desc' as const },
  },
};

export const leadRepository = {
  async findAll(options?: {
    includeArchived?: boolean;
    ownerName?: string;
    approvalStatus?: string;
  }): Promise<LeadWithActivities[]> {
    const where: {
      isArchived?: boolean;
      owner?: string;
      approvalStatus?: string;
    } = {};
    if (!options?.includeArchived) {
      where.isArchived = false;
    }
    if (options?.ownerName !== undefined) {
      where.owner = options.ownerName;
    }
    if (options?.approvalStatus) {
      where.approvalStatus = options.approvalStatus;
    }

    return prisma.lead.findMany({
      where,
      include: LEAD_INCLUDE,
      orderBy: [{ enquiryDate: 'desc' }, { createdAt: 'desc' }],
    });
  },

  async findById(id: string): Promise<LeadWithActivities | null> {
    return prisma.lead.findUnique({
      where: { id },
      include: LEAD_INCLUDE,
    });
  },

  async findAllTokens(): Promise<Array<{ id: string; token: string | null; enquiryDate: string; createdAt: Date }>> {
    return prisma.lead.findMany({
      select: { id: true, token: true, enquiryDate: true, createdAt: true },
    });
  },

  async ensureCampaignId(name: string): Promise<string | null> {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const c = await prisma.campaign.upsert({
      where: { name: trimmed },
      update: {},
      create: { name: trimmed, active: true, status: 'active' },
    });
    return c.id;
  },

  async findOwnerId(name: string): Promise<string | null> {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const m = await prisma.teamMember.findUnique({ where: { name: trimmed } });
    return m?.id ?? null;
  },

  async create(data: {
    id: string;
    token: string;
    name: string;
    phone: string;
    email: string;
    workEmail: string;
    institute: string;
    institutionId?: string | null;
    designation: string;
    city: string;
    state: string;
    source: string;
    campaign: string;
    product: string;
    owner: string;
    status: string;
    enquiryDate: string;
    nextFollowUp: string;
    value: string;
    lastContact: string;
    approvalStatus?: string;
    actorUserId?: string | null;
    notes?: Array<{ at: string; by: string; ch?: string; st?: string; text: string }>;
  }): Promise<LeadWithActivities> {
    const [ownerId, campaignId, institutionId] = await Promise.all([
      this.findOwnerId(data.owner),
      this.ensureCampaignId(data.campaign),
      data.institutionId !== undefined
        ? Promise.resolve(data.institutionId)
        : institutionService.findOrCreateByName(data.institute, {
            city: data.city,
            state: data.state,
            actorUserId: data.actorUserId || null,
          }),
    ]);

    return prisma.lead.create({
      data: {
        id: data.id,
        token: data.token,
        name: data.name,
        phone: data.phone,
        email: data.email,
        workEmail: data.workEmail,
        institute: data.institute,
        institutionId,
        designation: data.designation,
        city: data.city,
        state: data.state,
        source: data.source,
        campaign: data.campaign,
        product: data.product,
        owner: data.owner,
        status: data.status,
        enquiryDate: data.enquiryDate,
        nextFollowUp: data.nextFollowUp,
        value: data.value,
        lastContact: data.lastContact,
        approvalStatus: data.approvalStatus || 'approved',
        ownerId,
        campaignId,
        activities: data.notes?.length
          ? {
              create: data.notes.map((n) => ({
                at: n.at,
                by: n.by || '',
                ch: n.ch || '',
                st: n.st ?? null,
                text: n.text,
              })),
            }
          : undefined,
      },
      include: LEAD_INCLUDE,
    });
  },

  async update(
    id: string,
    patch: Partial<{
      token: string | null;
      name: string;
      phone: string;
      email: string;
      workEmail: string;
      institute: string;
      institutionId: string | null;
      designation: string;
      city: string;
      state: string;
      source: string;
      campaign: string;
      product: string;
      owner: string;
      status: string;
      enquiryDate: string;
      nextFollowUp: string;
      value: string;
      lastContact: string;
      approvalStatus: string;
      reviewedById: string | null;
      reviewedAt: Date | null;
      reviewNote: string;
      isArchived: boolean;
      archivedAt: Date | null;
      archivedReason: string;
    }>,
    newActivities?: Array<{ at: string; by: string; ch?: string; st?: string; text: string }>,
    actorUserId?: string | null,
  ): Promise<LeadWithActivities> {
    const extra: { ownerId?: string | null; campaignId?: string | null; institutionId?: string | null } = {};
    if (patch.owner !== undefined) {
      extra.ownerId = await this.findOwnerId(patch.owner);
    }
    if (patch.campaign !== undefined) {
      extra.campaignId = await this.ensureCampaignId(patch.campaign);
    }
    if (patch.institute !== undefined && patch.institutionId === undefined) {
      extra.institutionId = await institutionService.findOrCreateByName(patch.institute, {
        city: patch.city,
        state: patch.state,
        actorUserId: actorUserId || null,
      });
    }

    return prisma.lead.update({
      where: { id },
      data: {
        ...patch,
        ...extra,
        activities: newActivities?.length
          ? {
              create: newActivities.map((n) => ({
                at: n.at,
                by: n.by || '',
                ch: n.ch || '',
                st: n.st ?? null,
                text: n.text,
              })),
            }
          : undefined,
      },
      include: LEAD_INCLUDE,
    });
  },

  async countDependentRecords(id: string): Promise<{ activities: number; sheetReferences: number }> {
    const [activities, sheetReferences] = await Promise.all([
      prisma.activity.count({ where: { leadId: id } }),
      prisma.leadSheetReference.count({ where: { leadId: id } }),
    ]);
    return { activities, sheetReferences };
  },

  async archive(id: string, reason: string, actorName: string, today: string): Promise<LeadWithActivities> {
    return prisma.lead.update({
      where: { id },
      data: {
        isArchived: true,
        archivedAt: new Date(),
        archivedReason: reason.trim(),
        activities: {
          create: {
            at: today,
            by: actorName || '',
            ch: 'System',
            text: `Lead archived${reason.trim() ? `: ${reason.trim()}` : ''}`,
          },
        },
      },
      include: LEAD_INCLUDE,
    });
  },

  async restore(id: string, actorName: string, today: string): Promise<LeadWithActivities> {
    return prisma.lead.update({
      where: { id },
      data: {
        isArchived: false,
        archivedAt: null,
        archivedReason: '',
        activities: {
          create: {
            at: today,
            by: actorName || '',
            ch: 'System',
            text: 'Lead restored from archive',
          },
        },
      },
      include: LEAD_INCLUDE,
    });
  },

  async linkSheetReference(input: {
    leadId: string;
    sheetName: string;
    sheetRefId?: string;
    source?: string;
    importedById?: string | null;
  }): Promise<LeadSheetReference> {
    const sheetName = input.sheetName.trim();
    const sheetRefId = (input.sheetRefId || '').trim();
    return prisma.leadSheetReference.upsert({
      where: {
        leadId_sheetName_sheetRefId: {
          leadId: input.leadId,
          sheetName,
          sheetRefId,
        },
      },
      update: {
        source: (input.source || '').trim(),
      },
      create: {
        leadId: input.leadId,
        sheetName,
        sheetRefId,
        source: (input.source || '').trim(),
        importedById: input.importedById || null,
      },
    });
  },

  async resolveDuplicateTransaction(input: {
    primaryId: string;
    duplicateId: string;
    primaryPatch: Record<string, string>;
    noteText: string;
    actorName: string;
    today: string;
    reason: string;
  }): Promise<{ primary: LeadWithActivities; movedActivities: number; movedSheetRefs: number }> {
    return prisma.$transaction(async (tx) => {
      // Move all historical activities to the primary central Lead ID
      const movedActs = await tx.activity.updateMany({
        where: { leadId: input.duplicateId },
        data: { leadId: input.primaryId },
      });

      // Move sheet references while preserving unique constraint
      const dupRefs = await tx.leadSheetReference.findMany({
        where: { leadId: input.duplicateId },
      });
      const existingRefs = await tx.leadSheetReference.findMany({
        where: { leadId: input.primaryId },
      });
      const existingKeys = new Set(existingRefs.map((r) => `${r.sheetName}::${r.sheetRefId}`));
      let movedSheetRefs = 0;

      for (const sr of dupRefs) {
        const key = `${sr.sheetName}::${sr.sheetRefId}`;
        if (existingKeys.has(key)) {
          await tx.leadSheetReference.delete({ where: { id: sr.id } });
        } else {
          await tx.leadSheetReference.update({
            where: { id: sr.id },
            data: { leadId: input.primaryId },
          });
          movedSheetRefs++;
        }
      }

      // Archive the duplicate referencing the primary Lead ID (never silently drop)
      await tx.lead.update({
        where: { id: input.duplicateId },
        data: {
          isArchived: true,
          archivedAt: new Date(),
          archivedReason: `Merged into ${input.primaryId}${input.reason ? `: ${input.reason}` : ''}`,
        },
      });

      // Update primary with merged fields + audit trail activity
      const primary = await tx.lead.update({
        where: { id: input.primaryId },
        data: {
          ...input.primaryPatch,
          activities: {
            create: {
              at: input.today,
              by: input.actorName || '',
              ch: 'System',
              text: input.noteText,
            },
          },
        },
        include: LEAD_INCLUDE,
      });

      return { primary, movedActivities: movedActs.count, movedSheetRefs };
    });
  },

  async delete(id: string): Promise<void> {
    await prisma.lead.delete({ where: { id } });
  },

  async renameOwner(oldName: string, newName: string, newOwnerId: string): Promise<number> {
    const res = await prisma.lead.updateMany({
      where: { owner: oldName },
      data: { owner: newName, ownerId: newOwnerId },
    });
    return res.count;
  },
};
