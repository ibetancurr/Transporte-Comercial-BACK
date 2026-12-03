import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsLatitude, IsLongitude, IsNumber, IsOptional, Min } from 'class-validator';

export class EstimateTollsDto {
  @ApiProperty({ example: 4.711 })
  @IsLatitude()
  origenLat: number;

  @ApiProperty({ example: -74.0721 })
  @IsLongitude()
  origenLon: number;

  @ApiProperty({ example: 4.3014 })
  @IsLatitude()
  destinoLat: number;

  @ApiProperty({ example: -74.8061 })
  @IsLongitude()
  destinoLon: number;

  @ApiProperty({
    description: 'Categoría vehicular RNDC (C2, C3, C3S3) o categoría directa de peaje (I-V)',
    enum: ['C2', 'C3', 'C3S3', 'I', 'II', 'III', 'IV', 'V'],
    example: 'C3S3',
  })
  @IsIn(['C2', 'C3', 'C3S3', 'I', 'II', 'III', 'IV', 'V'])
  categoriaVehiculo: 'C2' | 'C3' | 'C3S3' | 'I' | 'II' | 'III' | 'IV' | 'V';

  @ApiProperty({ required: false, description: 'Ancho del corredor de búsqueda en kilómetros (por defecto 20 km)' })
  @IsOptional()
  @IsNumber()
  @Min(1)
  corredorKm?: number;
}
