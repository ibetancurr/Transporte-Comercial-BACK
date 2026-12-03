import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UserEntity } from '../users/entities/user.entity';
import { UserRole } from '../shared/types';
import { TollsService } from './tolls.service';
import { CreateTollDto, EstimateTollsDto } from './dto/toll.dto';

@ApiTags('Peajes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class TollsController {
  constructor(private readonly tollsService: TollsService) {}

  @Get('tolls')
  @ApiOperation({ summary: 'Listar estaciones de peaje activas en Colombia' })
  list() {
    return this.tollsService.findAllActive();
  }

  @Post('tolls')
  @ApiOperation({ summary: 'Registrar una nueva estación de peaje (solo operador)' })
  create(@Body() dto: CreateTollDto, @Req() req: Request) {
    if ((req.user as UserEntity).rol !== UserRole.DISPATCHER) {
      throw new ForbiddenException('Se requiere rol operador');
    }
    return this.tollsService.create(dto);
  }

  @Post('routes/estimate-tolls')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Estimar peajes que interceptan un corredor vial y su costo acumulado en COP' })
  estimate(@Body() dto: EstimateTollsDto) {
    return this.tollsService.estimateTolls(dto);
  }
}
