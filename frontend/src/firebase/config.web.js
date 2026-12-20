import { connectFirestoreEmulator } from '@firebase/firestore';
import { connectAuthEmulator, getAuth } from '@firebase/auth';
import { app, db, storage } from './firebaseCore';

const auth = getAuth(app);

if (app.options.projectId === 'demo-rufree') {
  connectAuthEmulator(auth, 'http://127.0.0.1:19099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 18080);
}

export { app, auth, db, storage };
