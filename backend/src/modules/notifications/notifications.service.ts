import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '../../database/db';
import { AppError } from '../../shared/errors';
import { DB_TOKEN } from '../../shared/tokens';
import type { AuthContext } from '../../shared/types';

@Injectable()
export class NotificationsService {
  constructor(@Inject(DB_TOKEN) private readonly db: Db) {}

  private unread(userId: string): number {
    return Number(
      (
        this.db
          .prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = 0')
          .get(userId) as any
      ).n,
    );
  }

  list(auth: AuthContext, rawLimit?: string) {
    const user = auth.user;
    const raw = Number(rawLimit);
    const limit = Number.isFinite(raw) && raw >= 1 ? Math.min(Math.floor(raw), 50) : 20;
    const rows = this.db
      .prepare(
        `SELECT * FROM notifications WHERE user_id = ? AND clinic_id = ?
         ORDER BY created_at DESC, rowid DESC LIMIT ?`,
      )
      .all(user.id, user.clinicId, limit) as any[];
    return {
      items: rows.map((n) => ({
        id: n.id,
        title: n.title,
        body: n.body,
        kind: n.kind,
        link: n.link ?? null,
        isRead: n.is_read === 1,
        createdAt: n.created_at,
      })),
      unreadCount: this.unread(user.id),
    };
  }

  markRead(auth: AuthContext, notificationId: string) {
    const user = auth.user;
    const row = this.db
      .prepare('SELECT id FROM notifications WHERE id = ? AND user_id = ?')
      .get(notificationId, user.id);
    if (!row) throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
    this.db
      .prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?')
      .run(notificationId, user.id);
    return { ok: true, unreadCount: this.unread(user.id) };
  }

  readAll(auth: AuthContext) {
    this.db
      .prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0')
      .run(auth.user.id);
    return { ok: true, unreadCount: 0 };
  }
}
