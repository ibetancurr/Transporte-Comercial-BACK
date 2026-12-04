import { Controller, Get, Post, Patch, Put, Body, Param, Req, UseGuards, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthenticatedUser } from '../shared/types';
import { RoutesService } from './routes.service';
import {
  CreateRouteDto,
  UpdateRouteStatusDto,
  SuspendRouteDto,
  CancelRouteDto,
  ReassignRouteDto,
  CreatePodDto,
  CreateInspectionDto,
} from './route.dto';

@ApiTags('Rutas')
@Controller('routes')
export class RoutesController {
  constructor(private readonly routes: RoutesService) {}

  @Get('track/:code')
  @ApiOperation({ summary: 'Consulta pública de tracking de carga por número de manifiesto' })
  @ApiResponse({ status: 200, description: 'Estado y recálculo de ETA del manifiesto consultado' })
  trackByManifest(@Param('code') code: string) {
    return this.routes.findByManifest(code);
  }

  @Get()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Listar rutas (propias para conductor, todas para operador)' })
  list(@Req() req: Request) {
    const user = req.user as AuthenticatedUser;
    return this.routes.list(user.id, user.rol);
  }

  @Post()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Crear o despachar una nueva ruta' })
  create(@Body() dto: CreateRouteDto, @Req() req: Request) {
    return this.routes.create(dto, (req.user as AuthenticatedUser).id);
  }

  @Get(':id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Obtener detalle de ruta' })
  get(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.routes.findOwned(id, (req.user as AuthenticatedUser).id);
  }

  @Patch(':id/status')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Actualizar estado de la ruta con registro en auditoría' })
  patchStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRouteStatusDto,
    @Req() req: Request,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.routes.updateStatus(id, dto.estado, user, {
      motivo: dto.motivo,
      latitud: dto.latitud,
      longitud: dto.longitud,
    });
  }

  @Put(':id/status')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Actualizar estado de la ruta (alias PUT)' })
  putStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRouteStatusDto,
    @Req() req: Request,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.routes.updateStatus(id, dto.estado, user, {
      motivo: dto.motivo,
      latitud: dto.latitud,
      longitud: dto.longitud,
    });
  }

  @Patch(':id/suspend')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Suspender temporalmente una ruta con motivo obligatorio' })
  @ApiResponse({ status: 200, description: 'Ruta suspendida y registrada en auditoría' })
  suspend(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SuspendRouteDto,
    @Req() req: Request,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.routes.suspendRoute(id, dto, user);
  }

  @Patch(':id/cancel')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Cancelar un viaje asignado (solo operador)' })
  @ApiResponse({ status: 200, description: 'Ruta cancelada y registrada en auditoría' })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelRouteDto,
    @Req() req: Request,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.routes.cancelRoute(id, dto, user);
  }

  @Patch(':id/reassign')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Cambiar conductor, recorrido o estado de un viaje (solo operador)' })
  @ApiResponse({ status: 200, description: 'Ruta reasignada o modificada y auditada' })
  reassign(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReassignRouteDto,
    @Req() req: Request,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.routes.reassignRoute(id, dto, user);
  }

  @Post(':id/pre-inspection')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Registrar y validar inspección pre-operacional del camión' })
  @ApiResponse({ status: 201, description: 'Inspección pre-operacional aprobada y almacenada' })
  createPreInspection(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateInspectionDto,
    @Req() req: Request,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.routes.createPreInspection(id, dto, user);
  }

  @Get(':id/pre-inspection')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Consultar inspecciones pre-operacionales de una ruta' })
  getPreInspections(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    const user = req.user as AuthenticatedUser;
    return this.routes.getPreInspections(id, user);
  }

  @Post(':id/pod')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Registrar Prueba de Entrega Digital (POD) con firma y fotos' })
  @ApiResponse({ status: 201, description: 'POD registrado y entrega finalizada' })
  createPod(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatePodDto,
    @Req() req: Request,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.routes.createPod(id, dto, user);
  }

  @Get(':id/pod')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Consultar pruebas de entrega digital (POD) de una ruta' })
  getPods(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    const user = req.user as AuthenticatedUser;
    return this.routes.getPods(id, user);
  }

  @Get(':id/audit')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Consultar bitácora transaccional de auditoría de una ruta' })
  getAudit(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    const user = req.user as AuthenticatedUser;
    return this.routes.getAuditLogs(id, user);
  }
}
