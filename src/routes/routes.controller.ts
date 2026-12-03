import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UserEntity } from '../users/entities/user.entity';
import { RoutesService } from './routes.service';
import {
  CreatePodDto,
  CreatePreInspectionDto,
  CreateRouteDto,
  SuspendRouteDto,
} from './route.dto';

@ApiTags('Rutas')
@Controller('routes')
export class RoutesController {
  constructor(private readonly routes: RoutesService) {}

  @Get('track/:code')
  @ApiOperation({ summary: 'Consulta pública del estado de una ruta por código de manifiesto' })
  trackByCode(@Param('code') code: string) {
    return this.routes.trackByManifestCode(code);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get()
  list(@Req() req: Request) {
    return this.routes.list((req.user as UserEntity).id);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post()
  create(@Body() dto: CreateRouteDto, @Req() req: Request) {
    return this.routes.create(dto, (req.user as UserEntity).id);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.routes.findOwned(id, (req.user as UserEntity).id);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post(':id/pre-inspection')
  @ApiOperation({ summary: 'Validar checklist pre-operacional del camión antes de pasar a en_ruta' })
  preInspection(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatePreInspectionDto,
    @Req() req: Request,
  ) {
    return this.routes.submitPreInspection(id, (req.user as UserEntity).id, dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Patch(':id/start')
  @ApiOperation({ summary: 'Iniciar o reanudar recorrido hacia estado en_ruta' })
  start(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.routes.startRoute(id, (req.user as UserEntity).id);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Patch(':id/suspend')
  @ApiOperation({ summary: 'Suspender viaje con motivo justificado hacia estado en_suspension' })
  suspend(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SuspendRouteDto,
    @Req() req: Request,
  ) {
    return this.routes.suspendRoute(id, (req.user as UserEntity).id, dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post(':id/pod')
  @ApiOperation({ summary: 'Registrar prueba de entrega digital (POD) y completar ruta' })
  registerPod(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatePodDto,
    @Req() req: Request,
  ) {
    return this.routes.registerPod(id, (req.user as UserEntity).id, dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get(':id/audit')
  @ApiOperation({ summary: 'Consultar bitácora de auditoría de cambios de estado de la ruta' })
  audit(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.routes.getAuditHistory(id, (req.user as UserEntity).id);
  }
}
