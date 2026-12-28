import { Injectable } from '@nestjs/common';
import { MailerService } from '@nestjs-modules/mailer';
import { SentMessageInfo } from 'nodemailer';
import * as hbs from 'handlebars';
import { join } from 'path';
import { readFileSync } from 'fs';

type MailError = {
  statusCode: number;
  message: string;
};

@Injectable()
export class SendMailService {
  constructor(private readonly mailerService: MailerService) {}

  /**
   * Envía un correo electrónico utilizando un servicio de correo.
   *
   * @returns {Promise<SentMessageInfo | MailError>} Una promesa que se resuelve cuando el correo electrónico ha sido enviado.
   */
  async sendMail(
    to: string,
    subject: string,
    template: string,
    context: unknown,
  ): Promise<SentMessageInfo | MailError> {
    if (
      to === undefined ||
      subject === undefined ||
      template === undefined ||
      context === undefined
    ) {
      const response = {
        statusCode: 500,
        message: `Error sending mail : ${'Datos incompletos'}`,
      } as MailError;

      return response;
    }

    const templatePath = join(
      __dirname,
      '../../templates',
      `${template}.hbs`,
    );
    const source = readFileSync(templatePath, 'utf-8').toString();
    const compiledTemplate = hbs.compile(source);

    const mailOptions = {
      to,
      subject,
      html: compiledTemplate(context),
    };

try {
  return await this.mailerService.sendMail(mailOptions);
} catch (error) {
  throw new Error(`Error sending mail: ${error.message || error}`);
}
  }
}
