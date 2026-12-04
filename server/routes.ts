import { Router } from 'express';
import { adminRouter } from './routes/adminRoutes.ts';
import { appointmentRouter } from './routes/appointmentRoutes.ts';
import { authRouter } from './routes/authRoutes.ts';
import { billingRouter } from './routes/billingRoutes.ts';
import { doctorRouter } from './routes/doctorRoutes.ts';
import { encounterRouter } from './routes/encounterRoutes.ts';
import { notificationRouter } from './routes/notificationRoutes.ts';
import { patientPortalRouter } from './routes/patientPortalRoutes.ts';
import { patientRouter } from './routes/patientRoutes.ts';
import { prescriptionRouter } from './routes/prescriptionRoutes.ts';
import { queueRouter } from './routes/queueRoutes.ts';

export const apiRouter = Router();

apiRouter.use('/auth', authRouter);
apiRouter.use('/notifications', notificationRouter);
apiRouter.use('/admin', adminRouter);
apiRouter.use('/doctors', doctorRouter);
apiRouter.use('/appointments', appointmentRouter);
apiRouter.use('/patients', patientRouter);
apiRouter.use('/queue', queueRouter);
apiRouter.use('/encounters', encounterRouter);
apiRouter.use('/prescriptions', prescriptionRouter);
apiRouter.use('/patient', patientPortalRouter);
apiRouter.use('/bills', billingRouter);
