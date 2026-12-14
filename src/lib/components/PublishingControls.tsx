import React, { useEffect, useRef, useState } from 'react';
import type { PostStatus } from '../types/index.js';
import { useToast } from '@/lib/components/ui/toast';

interface PublishingControlsProps {
  status: PostStatus;
  publishedAt?: Date;
  onSave: (status: PostStatus, publishedAt?: Date) => void;
  saving: boolean;
  mode: 'create' | 'edit';
  hasChanges: boolean;
  postId?: string;
  revisionPayload?: Record<string, unknown>;
  validateRevision?: () => boolean;
  onRevisionScheduled?: () => void;
  onLoadRevision?: (data: Record<string, unknown>) => void;
  onRevisionBusyChange?: (pending: boolean) => void;
}

type Revision = { id: string; scheduledFor: string; error: string | null };
type RevisionResult = { revision: Revision | null; post?: Record<string, unknown> };

async function requestRevision(url: string, method = 'GET', body?: object): Promise<RevisionResult> {
  const response = await fetch(url, {
    method,
    cache: 'no-store',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {})
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error || 'Could not access the scheduled update.');
  if (result?.revision !== null && (!result?.revision?.id || !Number.isFinite(Date.parse(result.revision.scheduledFor)))) {
    throw new Error('Invalid scheduled update response. Refresh and try again.');
  }
  return result;
}

// datetime-local needs wall-clock fields in the editor's timezone, including its DST offset.
const localMinute = (date: Date) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const displayDate = (date: Date) => date.toLocaleString(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short'
});

export const PublishingControls: React.FC<PublishingControlsProps> = ({
  status, publishedAt, onSave, saving, mode, hasChanges, postId,
  revisionPayload, validateRevision, onRevisionScheduled, onLoadRevision, onRevisionBusyChange
}) => {
  const { toast } = useToast();
  const [hydrated, setHydrated] = useState(false);
  const [showScheduler, setShowScheduler] = useState(false);
  const [scheduledDate, setScheduledDate] = useState('');
  const [revision, setRevision] = useState<Revision | null>();
  const [loaded, setLoaded] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const isPublished = status === 'published';
  const isScheduled = status === 'scheduled';
  const revisionUrl = postId ? `/api/admin/posts/${encodeURIComponent(postId)}/revision` : '';
  const disabled = saving || working;
  const updatedAt = revisionPayload?.updatedAt;
  const lastBase = useRef(updatedAt);
  const [staleId, setStaleId] = useState<string>();

  useEffect(() => {
    if (revision && updatedAt !== lastBase.current) setStaleId(revision.id);
    lastBase.current = updatedAt;
  }, [revision, updatedAt]);

  useEffect(() => {
    setHydrated(true);
    setShowScheduler(false);
    setRevision(undefined);
    setLoaded(false);
    setError('');
    if (!revisionUrl) return;
    let active = true;
    void requestRevision(revisionUrl)
      .then((result) => { if (active) setRevision(result.revision); })
      .catch((reason) => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, [revisionUrl, updatedAt, status, refresh]);

  const previousDate = isScheduled ? publishedAt : isPublished && revision ? new Date(revision.scheduledFor) : undefined;
  function openScheduler() {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(9, 0, 0, 0);
    setScheduledDate(localMinute(previousDate && previousDate > new Date() ? previousDate : tomorrow));
    setShowScheduler(true);
  }

  async function runRevisionAction(action: () => Promise<void>) {
    setError('');
    setWorking(true);
    onRevisionBusyChange?.(true);
    try {
      await action();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Scheduled update failed.');
    } finally {
      setWorking(false);
      onRevisionBusyChange?.(false);
    }
  }

  function loadRevision() {
    if (!onLoadRevision || !revision) return;
    if (hasChanges && !window.confirm('Replace your unsaved changes with the scheduled update?')) return;
    void runRevisionAction(async () => {
      const result = await requestRevision(revisionUrl + '?load=1&expectedRevisionId=' + encodeURIComponent(revision.id));
      if (!result.post || !result.revision) throw new Error('Scheduled update is no longer available.');
      onLoadRevision(result.post);
      setRevision(result.revision);
      setLoaded(true);
      setShowScheduler(false);
    });
  }

  function cancelRevision() {
    if (!revision || !window.confirm('Cancel this scheduled update? The current post will stay unchanged.')) return;
    void runRevisionAction(async () => {
      await requestRevision(revisionUrl, 'DELETE', { expectedRevisionId: revision.id });
      setRevision(null);
      setStaleId(undefined);
      setLoaded(false);
      setShowScheduler(false);
      toast({ title: 'Scheduled update canceled', variant: 'success' });
    });
  }

  function schedule() {
    // Keep the original instant if the same local minute occurs twice when clocks move back.
    const date = previousDate && localMinute(previousDate) === scheduledDate ? previousDate : new Date(scheduledDate);
    if (!Number.isFinite(date.getTime()) || date <= new Date() || localMinute(date) !== scheduledDate) {
      toast({ variant: 'destructive', title: 'Choose a valid future date and time' });
      return;
    }
    if (!isPublished) {
      onSave('scheduled', date);
      setShowScheduler(false);
      return;
    }
    if (!revisionUrl || !revisionPayload || revision === undefined || (validateRevision && !validateRevision())) return;
    if (revision && !window.confirm('Replace the scheduled update with the current editor contents and time?')) return;
    void runRevisionAction(async () => {
      const result = await requestRevision(revisionUrl, 'PUT', {
        payload: revisionPayload, scheduledFor: date.toISOString(), expectedRevisionId: revision?.id ?? null
      });
      if (!result.revision) throw new Error('Scheduled update could not be verified.');
      setRevision(result.revision);
      setShowScheduler(false);
      setLoaded(false);
      setStaleId(undefined);
      onRevisionScheduled?.();
      toast({ title: 'Update scheduled', description: 'The editor is showing the current live post.', variant: 'success' });
    });
  }

  function save(next: 'published' | 'draft') {
    if (revision && !window.confirm('Saving now will leave your scheduled update pending review. Continue?')) return;
    onSave(next);
  }

  return (
    <div className="card space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">Publishing</h4>
        <span className={`rounded-full px-2 py-1 text-xs font-medium capitalize ${isPublished
          ? 'bg-success/10 text-success' : isScheduled ? 'bg-info/10 text-info' : 'bg-muted text-muted-foreground'}`}>
          {status}
        </span>
      </div>
      {hydrated && publishedAt && (isPublished || isScheduled) && (
        <p className="text-xs text-muted-foreground">{isScheduled ? 'Scheduled for' : 'Published on'} {displayDate(publishedAt)}</p>
      )}
      {revision && (
        <div className="space-y-2 rounded-md border border-border p-3 text-sm">
          <p className="font-medium">{loaded ? 'Editing scheduled update' : 'Scheduled update'}</p>
          <p>{displayDate(new Date(revision.scheduledFor))}</p>
          {(revision.error || !isPublished || staleId === revision.id) && (
            <p role="alert" className="text-destructive">
              Review needed. {revision.error || (isPublished ? 'The live post has changed. Review and reschedule this update.' : 'The post is no longer published.')}
            </p>
          )}
          <button type="button" className="btn btn-outline btn-sm w-full" disabled={disabled} onClick={loadRevision}>
            Load scheduled update
          </button>
          <button type="button" className="btn btn-outline btn-sm w-full text-destructive" disabled={disabled} onClick={cancelRevision}>
            Cancel scheduled update
          </button>
        </div>
      )}
      {error ? (
        <div role="alert" className="space-y-2 text-sm text-destructive">
          <p>{error}</p>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setRefresh(value => value + 1)}>
            Refresh schedule
          </button>
        </div>
      ) : revisionUrl && revision === undefined && (
        <p role="status" className="text-xs text-muted-foreground">Checking scheduled updates…</p>
      )}

      <div className="space-y-2">
        <button type="button" className="btn btn-outline w-full" onClick={() => save('draft')}
          disabled={disabled || (status === 'draft' && !hasChanges)}>
          {saving ? 'Saving…' : status === 'draft' ? 'Save Draft' : 'Move to Draft'}
        </button>
        <button type="button" className="btn w-full" onClick={() => save('published')}
          disabled={disabled || (isPublished && !hasChanges)}>
          {isPublished ? (hasChanges ? 'Update Post' : 'Published') : 'Publish Now'}
        </button>
        {!showScheduler && (
          <button type="button" className="btn btn-outline w-full" onClick={openScheduler}
            disabled={disabled || (isPublished && (!revisionUrl || !revisionPayload || revision === undefined))}>
            {isScheduled ? 'Reschedule' : isPublished ? revision ? 'Reschedule update' : 'Schedule Update' : 'Schedule'}
          </button>
        )}
      </div>
      {showScheduler && (
        <div className="space-y-3 rounded-md bg-muted/60 p-3">
          <label htmlFor="scheduledDate" className="block text-sm font-medium text-foreground">
            Publish Date &amp; Time
          </label>
          <input id="scheduledDate" type="datetime-local" value={scheduledDate} disabled={disabled}
            className="w-full min-w-0 rounded-md border border-input px-2 py-2 text-sm"
            onChange={(event) => setScheduledDate(event.target.value)} min={localMinute(new Date())} />
          <p className="text-xs text-muted-foreground">{Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
          {isPublished && !hasChanges && !loaded && (
            <p className="text-xs">{revision ? 'Load the scheduled update or edit this post to replace it.' : 'Edit this post to schedule an update.'}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn flex-1" onClick={schedule}
              disabled={disabled || (isPublished && !hasChanges && !loaded)}>
              {working ? 'Scheduling…' : isPublished && revision ? 'Replace update' : 'Schedule'}
            </button>
            <button type="button" className="btn btn-outline flex-1" onClick={() => setShowScheduler(false)} disabled={disabled}>
              Cancel
            </button>
          </div>
        </div>
      )}
      <p className="border-t border-border pt-3 text-xs text-muted-foreground">
        {isPublished ? 'Scheduling an update keeps the current version live.' : mode === 'create'
          ? 'Save a draft to continue later.' : isScheduled ? 'The post will go live automatically.' : 'Drafts are visible only in the admin.'}
      </p>
    </div>
  );
};

export default PublishingControls;
