import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';

@ApiTags('Sistema y Monitoreo')
@Controller()
export class AppController {
  constructor(private readonly dataSource: DataSource) {}

  @Get('health')
  @ApiOperation({ summary: 'Verificar estado de salud de la API y conectividad con PostgreSQL' })
  @ApiResponse({ status: 200, description: 'Reporte de salud del servicio y base de datos' })
  async checkHealth() {
    let database: 'connected' | 'disconnected' = 'disconnected';
    try {
      await this.dataSource.query('SELECT 1');
      database = 'connected';
    } catch {
      database = 'disconnected';
    }

    const uptimeSeconds = Math.round(process.uptime());

    return {
      status: database === 'connected' ? 'ok' : 'degraded',
      servicio: 'Transporte Colombia Backend API',
      uptime: Number(process.uptime().toFixed(2)),
      uptimeSeconds,
      database,
      timestamp: new Date().toISOString(),
      entorno: process.env.NODE_ENV || 'development',
    };
  }
}
