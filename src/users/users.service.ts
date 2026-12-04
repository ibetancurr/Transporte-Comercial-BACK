import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { rethrowPrismaError } from '../database/prisma-errors';
import { UserRole, RouteStatus } from '../shared/types';

export interface UserCredentials {
  id: string;
  nombre: string;
  documento: string;
  rol: UserRole;
  passwordHash: string;
  creadoEn: Date;
  preguntaSeguridad: string | null;
  respuestaHash: string | null;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findDrivers(): Promise<Array<{
    id: string;
    nombre: string;
    documento: string;
    rol: string;
    viajeActivo?: { id: string; codigoManifiesto?: string | null; origen: string; destino: string; estado: string } | null;
  }>> {
    const drivers = await this.prisma.user.findMany({
      where: { rol: UserRole.DRIVER },
      include: {
        rutas: {
          where: { estado: { in: [RouteStatus.IN_TRANSIT, RouteStatus.SUSPENDED] } },
          orderBy: { etaPactado: 'asc' },
          take: 1,
          select: { id: true, codigoManifiesto: true, origenNombre: true, destinoNombre: true, estado: true },
        },
      },
      orderBy: { nombre: 'asc' },
    });

    return drivers.map((d) => {
      const active = d.rutas[0];
      return {
        id: d.id,
        nombre: d.nombre,
        documento: d.documento,
        rol: d.rol,
        viajeActivo: active
          ? {
              id: active.id,
              codigoManifiesto: active.codigoManifiesto,
              origen: active.origenNombre,
              destino: active.destinoNombre,
              estado: active.estado,
            }
          : null,
      };
    });
  }

  async findByDocument(documento: string): Promise<UserCredentials | null> {
    return this.prisma.user.findUnique({
      where: { documento },
      select: {
        id: true,
        nombre: true,
        documento: true,
        rol: true,
        passwordHash: true,
        creadoEn: true,
        preguntaSeguridad: true,
        respuestaHash: true,
      },
    });
  }

  async findById(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, nombre: true, documento: true, rol: true },
    });
    if (!user) {
      throw new NotFoundException(`Usuario con ID ${id} no encontrado`);
    }
    return user;
  }

  async create(data: Prisma.UserCreateInput) {
    try {
      return await this.prisma.user.create({ data });
    } catch (error) {
      rethrowPrismaError(error, {
        conflict: 'El documento ya está registrado',
        notFound: 'Usuario no encontrado',
      });
    }
  }

  async updatePassword(id: string, passwordHash: string): Promise<void> {
    try {
      await this.prisma.user.update({ where: { id }, data: { passwordHash } });
    } catch (error) {
      rethrowPrismaError(error, {
        conflict: 'El documento ya está registrado',
        notFound: `Usuario con ID ${id} no encontrado`,
      });
    }
  }
}
