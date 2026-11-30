import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/db/supabase-server';
import { verifyAuth, isAuthError } from '@/lib/auth-utils';
import { withApiTelemetry } from '@/lib/api-telemetry';


interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * PUT /api/notifications/[id]/read
 * Marks a single notification as read for the authenticated user.
 */
async function putHandler(request: NextRequest, context: RouteContext) {
  try {
    const user = await verifyAuth(request);

    const params = await context.params;
    const notificationId = parseInt(params.id, 10);
    if (isNaN(notificationId)) {
      return NextResponse.json({ error: 'Invalid notification ID.' }, { status: 400 });
    }

    const supabase = getSupabaseServerClient();
    const notificationTable = supabase.from('user_notifications');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const notificationQuery = notificationTable as any;
    const { data, error } = await notificationQuery
      .update({ is_read: true })
      .eq('id', notificationId)
      .eq('user_id', user.userId) // Ensure users can only mark their own notifications
      .select('id, is_read')
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: 'Failed to mark notification as read.', details: error.message },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        { error: 'Notification not found or does not belong to you.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ message: 'Notification marked as read.', notification: data });
  } catch (error: unknown) {
    if (isAuthError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: 'An unexpected error occurred.' }, { status: 500 });
  }
}

export const PUT = withApiTelemetry('PUT', '/api/notifications/:id/read', putHandler);
