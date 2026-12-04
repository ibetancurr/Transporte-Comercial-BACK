import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsEnum, IsOptional, IsString, MinLength, MaxLength } from 'class-validator';
import { UserRole } from '../../shared/types';

export class MobileEmailDto {
  @ApiProperty()
  @IsEmail() @MaxLength(254) correo: string;
}
export class MobileLoginDto extends MobileEmailDto {
  @ApiProperty()
  @IsString() @MinLength(6) @MaxLength(72) contrasena: string;
}
export class MobileRegisterDto extends MobileLoginDto {
  @ApiProperty()
  @IsString() @MinLength(2) @MaxLength(150) nombre: string;
  @ApiProperty()
  @IsString() @MinLength(3) @MaxLength(255) preguntaSeguridad: string;
  @ApiProperty()
  @IsString() @MinLength(1) @MaxLength(72) respuestaSeguridad: string;
  @ApiProperty({ required: false, enum: UserRole })
  @IsOptional()
  @IsEnum(UserRole)
  rol?: UserRole;
}
export class MobileAnswerDto extends MobileEmailDto {
  @ApiProperty()
  @IsString() @MinLength(1) @MaxLength(72) respuesta: string;
}
export class MobileResetDto extends MobileAnswerDto {
  @ApiProperty()
  @IsString() @MinLength(6) @MaxLength(72) nuevaContrasena: string;
}

export class ChangePasswordDto {
  @ApiProperty({ description: 'Contraseña vigente actual del usuario' })
  @IsString()
  @MinLength(6)
  @MaxLength(72)
  contrasenaActual: string;

  @ApiProperty({ description: 'Nueva contraseña deseada (mínimo 6 caracteres)' })
  @IsString()
  @MinLength(6)
  @MaxLength(72)
  nuevaContrasena: string;
}
