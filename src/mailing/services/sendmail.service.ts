import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { MailerService } from '@nestjs-modules/mailer';
import { SentMessageInfo } from 'nodemailer';
import * as hbs from 'handlebars';
import { join } from 'path';
import { readFileSync } from 'fs';

const MAIL_FAILURE_MESSAGE = 'No se pudo completar el envío de correo.';

@Injectable()
export class SendMailService {
  private readonly logger = new Logger(SendMailService.name);

  constructor(private readonly mailerService: MailerService) {}

  /**
   * Envía un correo electrónico utilizando un servicio de correo.
   *
   * @returns {Promise<SentMessageInfo>} Una promesa que se resuelve cuando el correo electrónico ha sido enviado.
   */
  async sendMail(
    to: string,
    subject: string,
    template: string,
    context: unknown,
  ): Promise<SentMessageInfo> {
    let stage:
      | 'validation'
      | 'template_read'
      | 'template_compile'
      | 'template_render'
      | 'smtp_send' = 'validation';

    try {
      if (
        typeof to !== 'string' ||
        !to.trim() ||
        typeof subject !== 'string' ||
        !subject.trim() ||
        typeof template !== 'string' ||
        !template.trim() ||
        context === undefined ||
        context === null
      ) {
        throw new Error('Required mail data is missing.');
      }

      const templatePath = join(
        __dirname,
        '../../templates',
        `${template}.hbs`,
      );
      stage = 'template_read';
      const source = readFileSync(templatePath, 'utf-8').toString();
      stage = 'template_compile';
      const compiledTemplate = hbs.compile(source);
      stage = 'template_render';
      const html = compiledTemplate(context);

      stage = 'smtp_send';
      const result: unknown = await this.mailerService.sendMail({
        to,
        subject,
        html,
      });
      if (!this.isRecipientAccepted(result, to)) {
        throw new Error('SMTP did not accept the recipient.');
      }
      return result as SentMessageInfo;
    } catch (error: unknown) {
      const errorCode = this.getSafeErrorCode(error);
      this.logger.error(
        JSON.stringify({
          event: 'mail_operation_failed',
          stage,
          ...(errorCode ? { errorCode } : {}),
        }),
      );
      throw new InternalServerErrorException(MAIL_FAILURE_MESSAGE);
    }
  }

  private getSafeErrorCode(error: unknown): string | undefined {
    if (typeof error !== 'object' || error === null || !('code' in error)) {
      return undefined;
    }

    const code = error.code;
    const safeCodes = new Set([
      'EAUTH',
      'ECONNECTION',
      'ETIMEDOUT',
      'ESOCKET',
      'EDNS',
      'ECONNREFUSED',
      'ECONNRESET',
      'EENVELOPE',
      'EMESSAGE',
      'EPIPE',
      'ENOENT',
      'EACCES',
      'EINVAL',
    ]);
    return typeof code === 'string' && safeCodes.has(code) ? code : undefined;
  }

  private isRecipientAccepted(result: unknown, recipient: string): boolean {
    if (
      typeof result !== 'object' ||
      result === null ||
      !('accepted' in result) ||
      !Array.isArray(result.accepted)
    ) {
      return false;
    }

    return result.accepted.some((acceptedRecipient: unknown) => {
      const address =
        typeof acceptedRecipient === 'string'
          ? acceptedRecipient
          : typeof acceptedRecipient === 'object' &&
              acceptedRecipient !== null &&
              'address' in acceptedRecipient &&
              typeof acceptedRecipient.address === 'string'
            ? acceptedRecipient.address
            : undefined;
      return address?.toLowerCase() === recipient.toLowerCase();
    });
  }
}
