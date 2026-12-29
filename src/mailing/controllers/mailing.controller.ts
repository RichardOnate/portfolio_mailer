import {
  Controller,
  Post,
  Body,
  UseGuards,
  InternalServerErrorException,
  HttpCode,
} from '@nestjs/common';
import { MailUserService } from '../services/mail-user.service';
import { MailNotificationService } from '../services/mail-notification.service';
import { CreateMailDto } from '../dto/create-mail.dto';
import { MailingResponseDto } from '../dto/mailing-response.dto';
import { ApiKeyGuard } from '../../guards/auth-guard';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

const MAIL_FAILURE_MESSAGE = 'No se pudo completar el envío de correo.';

@ApiTags('Mailing')
@ApiBearerAuth('API Key')
@Controller('mailing')
export class MailingController {
  constructor(
    private readonly userMailService: MailUserService,
    private readonly notificationService: MailNotificationService
  ) {}

  @Post()
  @HttpCode(202)
  @UseGuards(ApiKeyGuard)
  @ApiOperation({
    summary: 'Envia e-mail al usuario proveniente del formulario de contacto',
  })
  @ApiResponse({
    status: 202,
    description: 'Los dos correos se procesaron correctamente.',
    type: MailingResponseDto,
  })
  @ApiResponse({
    status: 500,
    description:
      'Falló al menos un envío. El otro correo podría haberse entregado.',
  })
  @ApiResponse({
    status: 400,
    description: 'El cuerpo de la solicitud no cumple el DTO.',
  })
  @ApiResponse({
    status: 401,
    description: 'La API Key está ausente o no es válida.',
  })

  async sendMail(
    @Body() createMailDto: CreateMailDto,
  ): Promise<MailingResponseDto> {
    try {
      await Promise.all([
        this.userMailService.usercontactMail(createMailDto),
        this.notificationService.mailNotification(createMailDto),
      ]);

      return { success: true, message: 'Email enviado con éxito', status: 202 };
    } catch {
      throw new InternalServerErrorException(MAIL_FAILURE_MESSAGE);
    }
  }
}
