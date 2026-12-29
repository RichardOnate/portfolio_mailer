import { MODULE_METADATA, GUARDS_METADATA } from '@nestjs/common/constants';
import {
  BadRequestException,
  ExecutionContext,
  InternalServerErrorException,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailingController } from '../mailing/controllers/mailing.controller';
import { CreateMailDto } from '../mailing/dto/create-mail.dto';
import { MailingModule } from '../mailing/mailing.module';
import { MailNotificationService } from '../mailing/services/mail-notification.service';
import { MailUserService } from '../mailing/services/mail-user.service';
import { ApiKeyGuard } from '../guards/auth-guard';

const validPayload = {
  fullName: 'Alice Example',
  email: 'alice@example.com',
  subject: 'Portfolio contact',
  message: 'I would like to discuss a project.',
};

function createExecutionContext(authorization?: string): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ headers: { authorization } }),
    }),
  } as ExecutionContext;
}

function createConfig(apiKey: string | undefined): ConfigService {
  return {
    get: jest.fn().mockReturnValue(apiKey),
  } as unknown as ConfigService;
}

describe('CreateMailDto and global validation options', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
  const metadata = {
    type: 'body' as const,
    metatype: CreateMailDto,
    data: '',
  };

  it('accepts the documented Astro payload fields', async () => {
    await expect(pipe.transform(validPayload, metadata)).resolves.toBeInstanceOf(
      CreateMailDto,
    );
  });

  it.each([
    ['non-string name', { ...validPayload, fullName: 42 }],
    ['whitespace-only name', { ...validPayload, fullName: '   ' }],
    ['oversized name', { ...validPayload, fullName: 'A'.repeat(101) }],
    ['invalid email', { ...validPayload, email: 'not-an-email' }],
    [
      'oversized email',
      { ...validPayload, email: `${'a'.repeat(246)}@example.com` },
    ],
    ['whitespace-only subject', { ...validPayload, subject: '   ' }],
    ['oversized subject', { ...validPayload, subject: 'A'.repeat(201) }],
    ['non-string message', { ...validPayload, message: 42 }],
    ['whitespace-only message', { ...validPayload, message: '   ' }],
    ['oversized message', { ...validPayload, message: 'x'.repeat(5001) }],
    ['additional property', { ...validPayload, unexpected: 'value' }],
  ])('rejects %s', async (_caseName, payload) => {
    await expect(pipe.transform(payload, metadata)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('ApiKeyGuard', () => {
  const expectedKey = 'a4f294e6319c47cda3317f7d62d6a19b';

  it('accepts a valid Bearer API key', () => {
    const guard = new ApiKeyGuard(createConfig(expectedKey));
    expect(
      guard.canActivate(
        createExecutionContext(`Bearer ${expectedKey}`),
      ),
    ).toBe(true);
  });

  it.each([
    ['missing authorization', undefined],
    ['wrong key', 'Bearer incorrect'],
    ['missing bearer scheme', expectedKey],
    ['malformed bearer header', `Bearer ${expectedKey} extra`],
  ])('rejects %s', (_caseName, authorization) => {
    const guard = new ApiKeyGuard(createConfig(expectedKey));
    expect(() =>
      guard.canActivate(createExecutionContext(authorization)),
    ).toThrow('Invalid or missing API key.');
  });

  it('fails construction when API_KEY is not configured', () => {
    expect(() => new ApiKeyGuard(createConfig(undefined))).toThrow(
      'API_KEY must be configured',
    );
  });

  it('is registered as the controller guard provider', () => {
    const providers = Reflect.getMetadata(
      MODULE_METADATA.PROVIDERS,
      MailingModule,
    ) as unknown[];
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      MailingController.prototype.sendMail,
    ) as unknown[];

    expect(providers).toContain(ApiKeyGuard);
    expect(guards).toContain(ApiKeyGuard);
  });
});

describe('MailingController HTTP results', () => {
  it('returns the existing 202 response only after both sends resolve', async () => {
    const userService = {
      usercontactMail: jest.fn().mockResolvedValue({ messageId: 'user-mail' }),
    } as unknown as MailUserService;
    const notificationService = {
      mailNotification: jest
        .fn()
        .mockResolvedValue({ messageId: 'notification-mail' }),
    } as unknown as MailNotificationService;
    const controller = new MailingController(userService, notificationService);

    await expect(controller.sendMail(validPayload)).resolves.toEqual({
      success: true,
      message: 'Email enviado con éxito',
      status: 202,
    });
  });

  it('returns a generic 500 when either send fails', async () => {
    const userService = {
      usercontactMail: jest.fn().mockRejectedValue(new Error('private SMTP info')),
    } as unknown as MailUserService;
    const notificationService = {
      mailNotification: jest.fn().mockResolvedValue({ messageId: 'mail' }),
    } as unknown as MailNotificationService;
    const controller = new MailingController(userService, notificationService);

    const response = controller.sendMail(validPayload);
    await expect(response).rejects.toMatchObject({
      message: 'No se pudo completar el envío de correo.',
    });
    await expect(response).rejects.toHaveProperty('status', 500);
  });

  it('documents that a failed request can still have delivered one email', async () => {
    let completeUserSend: (() => void) | undefined;
    let userMailDelivered = false;
    const userService = {
      usercontactMail: jest.fn(
        () =>
          new Promise<void>((resolve) => {
            completeUserSend = () => {
              userMailDelivered = true;
              resolve();
            };
          }),
      ),
    } as unknown as MailUserService;
    const notificationService = {
      mailNotification: jest.fn().mockRejectedValue(new Error('SMTP failed')),
    } as unknown as MailNotificationService;
    const controller = new MailingController(userService, notificationService);

    const response = controller.sendMail(validPayload);
    await expect(response).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );

    completeUserSend?.();
    await Promise.resolve();
    expect(userMailDelivered).toBe(true);
  });
});
