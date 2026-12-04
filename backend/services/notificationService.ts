import { notificationRepository } from '../repositories/notificationRepository.ts';
import { NotFoundError } from '../utils/errors.ts';

export const notificationService = {
  listMine(tenantId: string, userId: string) {
    return notificationRepository.listForUser(tenantId, userId);
  },

  markRead(tenantId: string, userId: string, notificationId: string): void {
    const changes = notificationRepository.markAsRead(tenantId, userId, notificationId);
    if (changes === 0) {
      throw new NotFoundError('Notification not found.');
    }
  },

  notifyUser(
    tenantId: string,
    userId: string | null | undefined,
    eventType: string,
    title: string,
    message: string
  ): void {
    if (!userId) return;
    notificationRepository.create(tenantId, userId, eventType, title, message);
  },
};
