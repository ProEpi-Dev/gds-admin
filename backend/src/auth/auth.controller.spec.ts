import { Test, TestingModule } from '@nestjs/testing';
import { UnauthorizedException, BadRequestException } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { getLoggerToken } from 'nestjs-pino';
import { AuthService } from './auth.service';
import { AuthRateLimitService } from './auth-rate-limit.service';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';

describe('AuthController', () => {
  let controller: AuthController;
  let authService: AuthService;
  const publicReq = { ip: '200.130.1.1' } as any;

  const mockLoginResponse = {
    token: 'mockToken',
    refreshToken: 'mockRefresh',
    user: {
      id: 1,
      name: 'Test User',
      email: 'test@example.com',
      active: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    participation: null,
    defaultForms: [],
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: {
            login: jest.fn(),
            refreshAccessToken: jest.fn(),
            logoutWithRefreshToken: jest.fn(),
            changePassword: jest.fn(),
            requestPasswordReset: jest.fn(),
            resetPassword: jest.fn(),
            signup: jest.fn(),
            requestEmailVerificationPublic: jest.fn(),
          },
        },
        AuthRateLimitService,
        {
          provide: getLoggerToken(AuthRateLimitService.name),
          useValue: { warn: jest.fn() },
        },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
    authService = module.get<AuthService>(AuthService);
  });

  describe('login', () => {
    it('deve retornar token e dados do usuário quando credenciais são válidas', async () => {
      const loginDto: LoginDto = {
        email: 'test@example.com',
        password: 'password123',
      };
      const mockReq = { socket: { remoteAddress: '127.0.0.1' }, headers: {}, ip: undefined } as any;

      jest.spyOn(authService, 'login').mockResolvedValue(mockLoginResponse);

      const result = await controller.login(loginDto, mockReq);

      expect(result).toEqual(mockLoginResponse);
      expect(authService.login).toHaveBeenCalledWith(loginDto, '127.0.0.1');
    });

    it('deve lançar UnauthorizedException quando credenciais são inválidas', async () => {
      const loginDto: LoginDto = {
        email: 'test@example.com',
        password: 'wrongPassword',
      };
      const mockReq = { socket: { remoteAddress: '192.168.1.1' }, headers: {}, ip: undefined } as any;

      jest
        .spyOn(authService, 'login')
        .mockRejectedValue(new UnauthorizedException('Invalid credentials'));

      await expect(controller.login(loginDto, mockReq)).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('changePassword', () => {
    it('deve alterar senha quando dados são válidos', async () => {
      const changePasswordDto: ChangePasswordDto = {
        currentPassword: 'oldPassword',
        newPassword: 'newPassword123',
      };

      const mockUser = { userId: 1, email: 'test@example.com' };

      jest.spyOn(authService, 'changePassword').mockResolvedValue(undefined);

      await controller.changePassword(changePasswordDto, mockUser);

      expect(authService.changePassword).toHaveBeenCalledWith(
        mockUser.userId,
        changePasswordDto,
      );
    });

    it('deve lançar UnauthorizedException quando senha atual está incorreta', async () => {
      const changePasswordDto: ChangePasswordDto = {
        currentPassword: 'wrongPassword',
        newPassword: 'newPassword123',
      };

      const mockUser = { userId: 1, email: 'test@example.com' };

      jest
        .spyOn(authService, 'changePassword')
        .mockRejectedValue(new UnauthorizedException('Senha atual incorreta'));

      await expect(
        controller.changePassword(changePasswordDto, mockUser),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('deve lançar BadRequestException quando nova senha é igual à atual', async () => {
      const changePasswordDto: ChangePasswordDto = {
        currentPassword: 'oldPassword',
        newPassword: 'oldPassword',
      };

      const mockUser = { userId: 1, email: 'test@example.com' };

      jest
        .spyOn(authService, 'changePassword')
        .mockRejectedValue(
          new BadRequestException(
            'A nova senha deve ser diferente da senha atual',
          ),
        );

      await expect(
        controller.changePassword(changePasswordDto, mockUser),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('refresh', () => {
    it('deve delegar refreshAccessToken ao service', async () => {
      const body = { refreshToken: 'a'.repeat(32) };
      const tokens = { token: 'newJwt', refreshToken: 'newRefresh' };
      jest.spyOn(authService, 'refreshAccessToken').mockResolvedValue(tokens);

      const result = await controller.refresh(body);

      expect(result).toEqual(tokens);
      expect(authService.refreshAccessToken).toHaveBeenCalledWith(body.refreshToken);
    });
  });

  describe('logout', () => {
    it('deve delegar logoutWithRefreshToken ao service', async () => {
      const body = { refreshToken: 'b'.repeat(32) };
      jest.spyOn(authService, 'logoutWithRefreshToken').mockResolvedValue(undefined);

      await controller.logout(body);

      expect(authService.logoutWithRefreshToken).toHaveBeenCalledWith(
        body.refreshToken,
      );
    });
  });

  describe('signup', () => {
    it('deve passar ip e userAgent ao signup', async () => {
      const signupDto = {
        name: 'N',
        email: 'n@e.com',
        password: 'password123',
        contextId: 1,
        acceptedLegalDocumentIds: [1],
      };
      const response = {
        user: { id: 2, name: 'N', email: 'n@e.com', active: true, createdAt: new Date(), updatedAt: new Date() },
        accessToken: 'jwt',
        refreshToken: 'rt',
        participation: {
          id: 1,
          userId: 2,
          context: { id: 1, name: 'Ctx' },
          startDate: new Date('2025-01-01'),
          endDate: null,
          active: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      };
      jest.spyOn(authService, 'signup').mockResolvedValue(response as any);

      const request = {
        ip: '10.0.0.1',
        headers: {},
        socket: { remoteAddress: '10.0.0.2' },
      } as any;

      const result = await controller.signup(signupDto as any, request, 'jest-agent');

      expect(authService.signup).toHaveBeenCalledWith(
        signupDto,
        '10.0.0.1',
        'jest-agent',
      );
      expect(result).toEqual(response);
    });
  });

  describe('forgotPassword', () => {
    it('deve retornar mensagem genérica', async () => {
      const dto = { email: 'user@example.com' };
      const message = {
        message:
          'Se o email estiver cadastrado, você receberá as instruções para redefinir sua senha.',
      };
      jest
        .spyOn(authService, 'requestPasswordReset')
        .mockResolvedValue(message);

      const result = await controller.forgotPassword(dto, publicReq);

      expect(result).toEqual(message);
      expect(authService.requestPasswordReset).toHaveBeenCalledWith(dto.email);
    });

    it('para de enviar emails ao mesmo endereço depois do limite', async () => {
      const dto = { email: 'user@example.com' };
      for (let i = 0; i < 5; i++) {
        await controller.forgotPassword(dto, publicReq);
      }

      await expect(controller.forgotPassword(dto, publicReq)).rejects.toThrow(
        'Muitas tentativas',
      );
      expect(authService.requestPasswordReset).toHaveBeenCalledTimes(5);
    });
  });

  describe('requestEmailVerification', () => {
    it('reenvia até o limite por endereço', async () => {
      const dto = { email: 'user@example.com' };
      for (let i = 0; i < 5; i++) {
        await controller.requestEmailVerification(dto, publicReq);
      }

      await expect(
        controller.requestEmailVerification(dto, publicReq),
      ).rejects.toThrow('Muitas tentativas');
      expect(authService.requestEmailVerificationPublic).toHaveBeenCalledTimes(
        5,
      );
    });
  });

  describe('resetPassword', () => {
    it('deve retornar 204 quando token e senha são válidos', async () => {
      const dto = { token: 'valid-token', newPassword: 'NewPass123' };
      jest.spyOn(authService, 'resetPassword').mockResolvedValue(undefined);

      await controller.resetPassword(dto);

      expect(authService.resetPassword).toHaveBeenCalledWith(
        dto.token,
        dto.newPassword,
      );
    });

    it('deve lançar BadRequestException quando token é inválido', async () => {
      const dto = { token: 'invalid-token', newPassword: 'NewPass123' };
      jest
        .spyOn(authService, 'resetPassword')
        .mockRejectedValue(
          new BadRequestException('Link inválido ou expirado'),
        );

      await expect(controller.resetPassword(dto)).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
