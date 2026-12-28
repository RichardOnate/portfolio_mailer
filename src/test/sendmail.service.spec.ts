import { MailerService } from '@nestjs-modules/mailer';
import { ConfigService } from '@nestjs/config';
import { MailNotificationService } from '../mailing/services/mail-notification.service';
import { MailUserService } from '../mailing/services/mail-user.service';

type SentMail = { to: string; subject: string; html: string };

function createConcurrentMailer() {
  const sentMails: SentMail[] = [];
  const mailer = {
    sendMail: jest.fn(async (options: SentMail) => {
      // Keep both calls in flight at once, then store the per-call options.
      await new Promise((resolve) => setTimeout(resolve, 0));
      sentMails.push({ ...options });
      return { messageId: options.to };
    }),
  } as unknown as MailerService;

  return { mailer, sentMails };
}

describe('MailUserService concurrent sends', () => {
  it('keeps Alice and Bob data isolated when requests overlap', async () => {
    const { mailer, sentMails } = createConcurrentMailer();
    const service = new MailUserService(mailer);

    await Promise.all([
      service.usercontactMail({
        fullName: 'Alice Example',
        email: 'alice@example.com',
        subject: 'Alice subject',
        message: 'Alice message',
      }),
      service.usercontactMail({
        fullName: 'Bob Example',
        email: 'bob@example.com',
        subject: 'Bob subject',
        message: 'Bob message',
      }),
    ]);

    const mailByRecipient = new Map(sentMails.map((mail) => [mail.to, mail]));
    const aliceMail = mailByRecipient.get('alice@example.com');
    const bobMail = mailByRecipient.get('bob@example.com');

    expect(sentMails).toHaveLength(2);
    expect(mailByRecipient.size).toBe(2);
    expect(aliceMail).toBeDefined();
    expect(aliceMail).toMatchObject({ subject: 'Formulario de contacto' });
    expect(aliceMail?.html).toContain('Alice Example');
    expect(aliceMail?.html).toContain('Alice subject');
    expect(aliceMail?.html).toContain('Alice message');
    expect(aliceMail?.html).not.toContain('Bob Example');
    expect(aliceMail?.html).not.toContain('Bob subject');
    expect(aliceMail?.html).not.toContain('Bob message');

    expect(bobMail).toBeDefined();
    expect(bobMail).toMatchObject({ subject: 'Formulario de contacto' });
    expect(bobMail?.html).toContain('Bob Example');
    expect(bobMail?.html).toContain('Bob subject');
    expect(bobMail?.html).toContain('Bob message');
    expect(bobMail?.html).not.toContain('Alice Example');
    expect(bobMail?.html).not.toContain('Alice subject');
    expect(bobMail?.html).not.toContain('Alice message');
  });
});

describe('MailNotificationService concurrent sends', () => {
  it('keeps each notification context isolated for the shared recipient', async () => {
    const { mailer, sentMails } = createConcurrentMailer();
    const config = {
      get: jest.fn().mockReturnValue('owner@example.com'),
    } as unknown as ConfigService;
    const service = new MailNotificationService(mailer, config);

    await Promise.all([
      service.mailNotification({
        fullName: 'Alice Example',
        email: 'alice@example.com',
        subject: 'Alice subject',
        message: 'Alice message',
      }),
      service.mailNotification({
        fullName: 'Bob Example',
        email: 'bob@example.com',
        subject: 'Bob subject',
        message: 'Bob message',
      }),
    ]);

    const notificationsByContact = new Map(
      sentMails.map((mail) => [
        mail.html.includes('alice@example.com') ? 'alice' : 'bob',
        mail,
      ]),
    );
    const aliceNotification = notificationsByContact.get('alice');
    const bobNotification = notificationsByContact.get('bob');

    expect(sentMails).toHaveLength(2);
    expect(sentMails.every((mail) => mail.to === 'owner@example.com')).toBe(true);
    expect(notificationsByContact.size).toBe(2);
    expect(aliceNotification?.subject).toBe(
      'Notificación de contacto vía formulario',
    );
    expect(aliceNotification?.html).toContain('Alice Example');
    expect(aliceNotification?.html).toContain('Alice subject');
    expect(aliceNotification?.html).toContain('Alice message');
    expect(aliceNotification?.html).not.toContain('Bob Example');
    expect(aliceNotification?.html).not.toContain('Bob subject');
    expect(aliceNotification?.html).not.toContain('Bob message');

    expect(bobNotification?.subject).toBe(
      'Notificación de contacto vía formulario',
    );
    expect(bobNotification?.html).toContain('Bob Example');
    expect(bobNotification?.html).toContain('Bob subject');
    expect(bobNotification?.html).toContain('Bob message');
    expect(bobNotification?.html).not.toContain('Alice Example');
    expect(bobNotification?.html).not.toContain('Alice subject');
    expect(bobNotification?.html).not.toContain('Alice message');
  });
});
