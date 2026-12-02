import { Controller, Get, Post, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { TollsService } from './tolls.service';
import { EstimateTollsDto } from './tolls.dto';

@ApiTags('Peajes y Costos Viales')
@Controller()
export class TollsController {
  constructor(private readonly tollsService: TollsService) {}

  @Get('tolls')
  @ApiOperation({ summary: 'Listar catálogo de estaciones de peaje nacionales con tarifas por categoría' })
  @ApiResponse({ status: 200, description: 'Catálogo de estaciones de peaje en Colombia' })
  listTolls() {
    return this.tollsService.findAll();
  }

  @Post('routes/estimate-tolls')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Estimar estaciones de peaje y costo total en COP según categoría vehicular (C2, C3, C3S3)' })
  @ApiResponse({ status: 201, description: 'Desglose de peajes interceptados y costo acumulado en COP' })
  estimateRouteTolls(@Body() dto: EstimateTollsDto) {
    return this.tollsService.estimateTolls(dto);
  }
}
