// Added only to the reviewed V1 Edge package. The OAuth principal never receives a native ticket.
import { z } from 'zod';

const text = (n) =>
  z
    .string()
    .min(1)
    .max(n)
    .refine((s) => s.trim() === s && !/[\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/.test(s));
const input = {
  operation: z.enum(['create', 'update']),
  ref: z
    .string()
    .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,59}$/)
    .describe('Stable opaque reference for this instruction. Reuse on retry.'),
  kind: z.enum(['email', 'text', 'voice']),
  source: text(120),
  excerpt: text(1000),
  title: text(200),
  nextAction: text(500),
  priority: z.number().int().min(1).max(3).optional(),
  propertyId: z.string().uuid().optional(),
  unitId: z.string().uuid().optional(),
  tenancyId: z.string().uuid().optional(),
  leaseId: z.string().uuid().optional(),
  workflow: z.enum(['maintenance', 'renewal', 'properties', 'notices', 'listings']).optional(),
  description: text(1000).optional(),
  due: z.iso.date().optional(),
  followUp: z.iso.date().optional(),
  waiting: z.enum(['Leslie', 'Garry', 'Vendor', 'Tenant']).optional(),
  reason: text(500).optional(),
  taskId: z.string().uuid().optional(),
  version: z.iso.datetime({ offset: true }).optional(),
};

export function registerProposal(register, rpc) {
  const note =
    'Use only redacted operational evidence. For create include priority 1, 2 or 3 and only confirmed links and dates. For update supply the saved taskId, title, exact version and a new nextAction only. Keep the same ref and fields on retry. Never infer an amount, date or completion.';
  const hints = { destructiveHint: false, idempotentHint: true, openWorldHint: false };
  const read = async (item) => {
    const result = await rpc('status', item, 'ops_proposal_delivery');
    if (
      result?.schema !== 'ops.pending.v1' ||
      result.ref !== item.ref ||
      !z.uuid().safeParse(result.id).success ||
      !['pending', 'approved', 'rejected'].includes(result.status)
    )
      throw Error('Delivery not verified. Check the original reference in Ops.');
    return result;
  };
  register(
    'submit_task_proposal',
    'Send proposal to Oaktown Ops',
    'Queue one proposal for staff review in Ops. This never creates or changes a task. ' + note,
    input,
    { ...hints, readOnlyHint: false },
    async (item) => {
      if (
        (item.operation === 'create'
          ? !item.priority ||
            item.taskId ||
            item.version ||
            (item.unitId && !item.propertyId) ||
            ((item.tenancyId || item.leaseId) && !item.unitId) ||
            (item.workflow && !item.propertyId) ||
            (item.leaseId && item.workflow && item.workflow !== 'renewal') ||
            !!item.reason !== !!item.waiting
          : !item.taskId ||
            !item.version ||
            Object.keys(item).some(
              (k) =>
                ![
                  'operation',
                  'ref',
                  'source',
                  'kind',
                  'excerpt',
                  'title',
                  'nextAction',
                  'taskId',
                  'version',
                ].includes(k),
            )) ||
        /\boaktown\s+(ops|brain)\b|\b(?:github|supabase|pull request)\b/i.test(
          item.title + ' ' + item.nextAction,
        )
      )
        throw Error('Check fields and confirmed relationships before proposing.');
      try {
        const saved = await rpc('submit', item, 'ops_proposal_delivery');
        const result = await read(item);
        if (result.id !== saved?.id || saved?.ref !== item.ref) throw Error();
        return result;
      } catch {
        throw Error(
          'Delivery unverified. Use check_task_proposal with the original fields. Do not submit another reference.',
        );
      }
    },
  );
  register(
    'check_task_proposal',
    'Check proposal delivery',
    'Read the delivery state for the exact original submission. ' + note,
    input,
    { ...hints, readOnlyHint: true },
    read,
  );
}
