import { MailerService } from '@nestjs-modules/mailer';
import { InternalServerErrorException, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as handlebars from 'handlebars';
import { ConfigService } from '@nestjs/config';
import { MailNotificationService } from '../mailing/services/mail-notification.service';
import { MailUserService } from '../mailing/services/mail-user.service';
import { SendMailService } from '../mailing/services/sendmail.service';

type SentMail = { to: string; subject: string; html: string };

function createConcurrentMailer() {
  const sentMails: SentMail[] = [];
  const mailer = {
    sendMail: jest.fn(async (options: SentMail) => {
      // Keep both calls in flight at once, then store the per-call options.
      await new Promise((resolve) => setTimeout(resolve, 0));
      sentMails.push({ ...options });
      return { accepted: [options.to], rejected: [], messageId: options.to };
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

describe('SendMailService error handling and template safety', () => {
  const mailData = {
    fullName: '<img src="x" onerror="alert(1)">',
    email: 'alice@example.com',
    subject: 'Contact request',
    message: 'Hello',
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('escapes user supplied HTML in the user email template', async () => {
    const mailer = {
      sendMail: jest.fn().mockResolvedValue({
        accepted: [mailData.email],
        rejected: [],
        messageId: 'sent',
      }),
    } as unknown as MailerService;
    const service = new SendMailService(mailer);

    await service.sendMail(
      mailData.email,
      'Formulario de contacto',
      'contact-form-user',
      mailData,
    );

    const html = (mailer.sendMail as jest.Mock).mock.calls[0][0].html as string;
    expect(html).toContain('&lt;img');
    expect(html).not.toContain('<img src="x"');
  });

  it('throws a controlled error for incomplete send data', async () => {
    const mailer = {
      sendMail: jest.fn(),
    } as unknown as MailerService;
    const service = new SendMailService(mailer);
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    await expect(
      service.sendMail(
        undefined as unknown as string,
        'subject',
        'contact-form-user',
        mailData,
      ),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(mailer.sendMail).not.toHaveBeenCalled();
    expect(loggerSpy).toHaveBeenCalled();
  });

  it('logs safe SMTP metadata and does not return provider details', async () => {
    const internalMessage = 'SMTP secret details and credential material';
    const mailer = {
      sendMail: jest.fn().mockRejectedValue(new Error(internalMessage)),
    } as unknown as MailerService;
    const service = new SendMailService(mailer);
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    await expect(
      service.sendMail(
        mailData.email,
        'Formulario de contacto',
        'contact-form-user',
        mailData,
      ),
    ).rejects.toMatchObject({
      status: 500,
      message: 'No se pudo completar el envío de correo.',
    });

    expect(JSON.stringify(loggerSpy.mock.calls)).not.toContain(internalMessage);
    expect(JSON.stringify(loggerSpy.mock.calls)).not.toContain(mailData.email);
  });

  it('treats a resolved SMTP result with a rejected recipient as a failure', async () => {
    const mailer = {
      sendMail: jest.fn().mockResolvedValue({
        accepted: [],
        rejected: [mailData.email],
        messageId: 'rejected',
      }),
    } as unknown as MailerService;
    const service = new SendMailService(mailer);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    await expect(
      service.sendMail(
        mailData.email,
        'Formulario de contacto',
        'contact-form-user',
        mailData,
      ),
    ).rejects.toMatchObject({
      status: 500,
      message: 'No se pudo completar el envío de correo.',
    });
  });

  it('converts template read failures to the same controlled error', async () => {
    const mailer = {
      sendMail: jest.fn(),
    } as unknown as MailerService;
    const service = new SendMailService(mailer);
    jest.spyOn(fs, 'readFileSync').mockImplementation(() => {
      throw new Error('private filesystem details');
    });
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    await expect(
      service.sendMail(
        mailData.email,
        'Formulario de contacto',
        'contact-form-user',
        mailData,
      ),
    ).rejects.toMatchObject({
      status: 500,
      message: 'No se pudo completar el envío de correo.',
    });
    expect(mailer.sendMail).not.toHaveBeenCalled();
  });

  it('converts template compilation failures to the same controlled error', async () => {
    const mailer = {
      sendMail: jest.fn(),
    } as unknown as MailerService;
    const service = new SendMailService(mailer);
    jest.spyOn(handlebars, 'compile').mockImplementation(() => {
      throw new Error('private template details');
    });
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    await expect(
      service.sendMail(
        mailData.email,
        'Formulario de contacto',
        'contact-form-user',
        mailData,
      ),
    ).rejects.toMatchObject({
      status: 500,
      message: 'No se pudo completar el envío de correo.',
    });
    expect(mailer.sendMail).not.toHaveBeenCalled();
  });
});
