import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ServeStaticModule } from '@nestjs/serve-static';
import { HeaderResolver, I18nModule, QueryResolver } from 'nestjs-i18n';
import * as path from 'path';
import * as fs from 'fs';

// Determine i18n path with fallback for production / dist
const distI18nPath = path.join(__dirname, 'i18n');
const srcI18nPath = path.join(process.cwd(), 'src', 'i18n');
const resolvedI18nPath = fs.existsSync(distI18nPath) ? distI18nPath : srcI18nPath;

// Shared & Core Modules
import { PrismaModule } from './shared/prisma/prisma.module';
import { TenancyModule } from './core/tenancy/tenancy.module';
import { ModulesModule } from './core/modules/modules.module';
import { AuthModule } from './core/auth/auth.module';
import { UsersModule } from './core/users/users.module';
import { BranchesModule } from './core/branches/branches.module';
import { RbacModule } from './core/rbac/rbac.module';
import { AuditModule } from './core/audit/audit.module';
import { FilesModule } from './core/files/files.module';
import { MailModule } from './core/mail/mail.module';
import { NotificationsModule } from './core/notifications/notifications.module';
import { QueueModule } from './core/queue/queue.module';
import { SubscriptionsModule } from './core/subscriptions/subscriptions.module';
import { SidebarMetricsModule } from './core/sidebar/sidebar-metrics.module';
import { ConnectionsModule } from './core/connections/connections.module';
import { UserRegistrationModule } from './core/user-registration/user-registration.module';

// Domain Modules
import { LabModule } from './modules/lab/lab.module';
import { ExpensesModule } from './modules/expenses/expenses.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { FinanceModule } from './modules/finance/finance.module';
import { RemindersModule } from './modules/reminders/reminders.module';
import { ClinicModule } from './modules/clinic/clinic.module';
import { SupportModule } from './modules/support/support.module';

@Module({
  imports: [
    // Configuration
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.example'],
    }),

    // Internationalization (Backend i18n)
    I18nModule.forRoot({
      fallbackLanguage: 'en',
      loaderOptions: {
        path: resolvedI18nPath,
        watch: process.env.NODE_ENV !== 'production',
      },
      resolvers: [
        new HeaderResolver(['x-custom-lang', 'accept-language']),
        new QueryResolver(['lang', 'l']),
      ],
    }),

    // Frontend SPA static hosting
    ServeStaticModule.forRoot({
      rootPath: path.join(process.cwd(), 'client', 'dist'),
      exclude: ['/api/(.*)', '/api'],
      serveStaticOptions: {
        fallthrough: true,
      },
    }),

    // Shared & Core Platform Modules
    PrismaModule,
    TenancyModule,
    SubscriptionsModule,
    ModulesModule,
    AuthModule,
    UsersModule,
    BranchesModule,
    RbacModule,
    AuditModule,
    FilesModule,
    QueueModule,
    MailModule,
    NotificationsModule,
    SidebarMetricsModule,
    ConnectionsModule,
    UserRegistrationModule,

    // Domain Modules
    LabModule,
    ExpensesModule,
    InventoryModule,
    FinanceModule,
    RemindersModule,
    ClinicModule,
    SupportModule,
  ],
})
export class AppModule {}
