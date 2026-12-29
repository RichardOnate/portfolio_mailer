import { ApiProperty } from "@nestjs/swagger";
import { IsString, IsNotEmpty, IsEmail, Matches, MaxLength } from 'class-validator';

export class CreateMailDto {
    @IsString()
    @IsNotEmpty()
    @Matches(/\S/, { message: 'El nombre no puede contener solo espacios' })
    @MaxLength(100)
    @ApiProperty({
        description: 'Nombre completo del usuario',
        default: 'John Doe',
        maxLength: 100,
      })
    fullName: string;
  
    @IsNotEmpty()
    @IsEmail()
    @MaxLength(254)
    @ApiProperty({
        description: 'Email del usuario',
        default: 'example@example.com',
        maxLength: 254,
    })
    email: string;

    @IsString()
    @IsNotEmpty()
    @Matches(/\S/, { message: 'El asunto no puede contener solo espacios' })
    @MaxLength(200)
    @ApiProperty({
        description: 'Asunto del mensaje',
        default: 'Contacto',
        maxLength: 200,
    })
    subject: string;
  
    @IsString()
    @IsNotEmpty()
    @Matches(/\S/, { message: 'El mensaje no puede contener solo espacios' })
    @MaxLength(5000)
    @ApiProperty({
        description: 'Mensaje del usuario',
        default: 'Esto es un mensaje de prueba',
        maxLength: 5000,
    })
    message: string;
  
}
