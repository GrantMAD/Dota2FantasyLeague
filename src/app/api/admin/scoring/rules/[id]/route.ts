import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/db/supabase-server';
import { verifyAdminAuth } from '@/lib/auth-utils';
import { logAuditAction } from '@/lib/audit-logger';
import { withApiTelemetry } from '@/lib/api-telemetry';


async function patchHandler(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const adminId = await verifyAdminAuth(request);

    const { id } = await params;
    const ruleId = parseInt(id, 10);
    const body = await request.json();
    const { value, is_enabled } = body;

    if (value !== undefined && typeof value !== 'number') {
      return NextResponse.json({ error: 'Rule value must be a number.' }, { status: 400 });
    }
    if (is_enabled !== undefined && typeof is_enabled !== 'boolean') {
      return NextResponse.json({ error: 'Rule enabled state must be a boolean.' }, { status: 400 });
    }

    const supabase = getSupabaseServerClient();

    // 1. Verify the rule is not published yet
    const { data: rule, error: fetchError } = await supabase
      .from('scoring_rules')
      .select('id, season_id, version, rule_key, value, is_enabled, is_published')
      .eq('id', ruleId)
      .single();

    if (fetchError || !rule) {
      return NextResponse.json({ error: 'Rule not found' }, { status: 404 });
    }

    if (rule.is_published) {
      return NextResponse.json({ error: 'Cannot modify a published rule version' }, { status: 400 });
    }

    // 2. Update the rule
    const updates: { value?: number; is_enabled?: boolean; updated_at: string } = {
      updated_at: new Date().toISOString(),
    };
    if (value !== undefined) updates.value = value;
    if (is_enabled !== undefined) updates.is_enabled = is_enabled;

    const { error: updateError } = await supabase
      .from('scoring_rules')
      .update(updates)
      .eq('id', ruleId);

    if (updateError) throw updateError;

    await logAuditAction({
      tableName: 'scoring_rules',
      recordId: ruleId,
      action: 'UPDATE',
      changedBy: adminId,
      oldValues: {
        rule_key: rule.rule_key,
        ...(value !== undefined ? { value: rule.value } : {}),
        ...(is_enabled !== undefined ? { is_enabled: rule.is_enabled } : {}),
      },
      newValues: {
        rule_key: rule.rule_key,
        ...(value !== undefined ? { value } : {}),
        ...(is_enabled !== undefined ? { is_enabled } : {}),
      },
      reason: `Admin updated scoring rule in season ${rule.season_id}, version ${rule.version}`,
    });

    return NextResponse.json({ message: 'Rule updated successfully' });
  } catch (error: unknown) {
    console.error('Error updating rule:', error);
    const status = typeof error === 'object' && error !== null && 'status' in error
      ? Number(error.status)
      : 500;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to update scoring rule.' },
      { status }
    );
  }
}

export const PATCH = withApiTelemetry('PATCH', '/api/admin/scoring/rules/:id', patchHandler);
