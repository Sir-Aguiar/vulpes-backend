import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  cert,
  deleteApp,
  getApps,
  initializeApp,
  type App,
} from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { EnvService } from '../../config/env.service';

const FIREBASE_APP_NAME = 'game-service';

@Injectable()
export class FirestoreService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FirestoreService.name);
  private readonly firebaseApp: App;
  private readonly ownsApp: boolean;
  readonly db: Firestore;

  constructor(env: EnvService) {
    const existing = getApps().find((app) => app.name === FIREBASE_APP_NAME);
    this.ownsApp = !existing;
    this.firebaseApp =
      existing ??
      initializeApp(
        {
          credential: cert({
            projectId: env.get('FIREBASE_PROJECT_ID'),
            clientEmail: env.get('FIREBASE_CLIENT_EMAIL'),
            privateKey: env.get('FIREBASE_PRIVATE_KEY').replace(/\\n/g, '\n'),
          }),
        },
        FIREBASE_APP_NAME,
      );
    this.db = getFirestore(this.firebaseApp);
  }

  onModuleInit(): void {
    this.logger.log(
      `Firestore initialized for ${this.firebaseApp.options.projectId}`,
    );
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.ownsApp) {
      return;
    }

    await deleteApp(this.firebaseApp);
    this.logger.log('Firestore disconnected');
  }
}
