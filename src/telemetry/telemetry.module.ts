import { Module, Controller, Post, Body, Req, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Request } from 'express';
import { TelemetryBatchDto } from './telemetry.dto';
import { RoutesModule } from '../routes/routes.module';
import { RoutesService } from '../routes/routes.service';
import { AuthenticatedUser } from '../shared/types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PrismaService } from '../database/prisma.service';

@ApiTags('Telemetría')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('telemetry')
class TelemetryController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly routes: RoutesService,
  ) {}

  @Post('batch')
  async batch(@Body() dto: TelemetryBatchDto, @Req() req: Request) {
    await this.routes.findOwned(dto.routeId, (req.user as AuthenticatedUser).id);

    const result = await this.prisma.telemetryPoint.createMany({
      data: dto.points.map((point) => ({
        ...point,
        routeId: dto.routeId,
        capturedAt: new Date(point.capturedAt),
      })),
    });

    return { savedCount: result.count };
  }
}

@Module({
  imports: [RoutesModule],
  controllers: [TelemetryController],
})
export class TelemetryModule {}
