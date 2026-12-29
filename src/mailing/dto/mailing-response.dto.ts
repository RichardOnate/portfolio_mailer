import { ApiProperty } from '@nestjs/swagger';

export class MailingResponseDto {
  @ApiProperty({ example: true })
  success: boolean;

  @ApiProperty({ example: 'Email enviado con éxito' })
  message: string;

  @ApiProperty({ example: 202 })
  status: number;
}
