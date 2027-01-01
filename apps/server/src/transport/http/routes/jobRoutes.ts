import { Router } from 'express';
import type { JobService } from '../../../application/useCases/jobService.js';
import type { ProfileService } from '../../../application/useCases/profileService.js';
import type { ResumeService } from '../../../application/useCases/resumeService.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { requireAuthUser, type AuthenticatedRequest } from '../middleware/authMiddleware.js';
import {
  analyzeJobSchema,
  createResumeSchema,
  listJobsQuerySchema,
  previewResumeSchema,
  updateJobSchema,
  updateResumeSchema,
  upsertProfileSchema,
} from '../validation/schemas.js';

export function createJobRouter(
  profileService: ProfileService,
  resumeService: ResumeService,
  jobService: JobService,
): Router {
  const router = Router();

  // Profile
  router.get(
    '/profile',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const profile = await profileService.getProfile(auth.userId);
      res.status(200).json({ profile });
    }),
  );

  router.put(
    '/profile',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const body = upsertProfileSchema.parse(req.body);
      const profile = await profileService.upsertProfile({
        userId: auth.userId,
        ...body,
      });
      res.status(200).json({ profile });
    }),
  );

  // Resumes (LaTeX)
  router.get(
    '/resumes',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const items = await resumeService.listResumes(auth.userId);
      res.status(200).json({ items });
    }),
  );

  router.post(
    '/resumes/preview',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      requireAuthUser(req);
      const body = previewResumeSchema.parse(req.body);
      const parsed = resumeService.previewLatex(body.contentTex);
      res.status(200).json({ parsed });
    }),
  );

  router.get(
    '/resumes/:id',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const resume = await resumeService.getResume(req.params.id ?? '', auth.userId);
      res.status(200).json({ resume });
    }),
  );

  router.post(
    '/resumes',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const body = createResumeSchema.parse(req.body);
      const resume = await resumeService.createResume({
        userId: auth.userId,
        ...body,
      });
      res.status(201).json({ resume });
    }),
  );

  router.patch(
    '/resumes/:id',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const body = updateResumeSchema.parse(req.body);
      const resume = await resumeService.updateResume(req.params.id ?? '', auth.userId, body);
      res.status(200).json({ resume });
    }),
  );

  router.delete(
    '/resumes/:id',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      await resumeService.deleteResume(req.params.id ?? '', auth.userId);
      res.status(204).send();
    }),
  );

  // Jobs & Resume Fit Matching
  router.get(
    '/jobs',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const query = listJobsQuerySchema.parse(req.query);
      const items = await jobService.listJobs(auth.userId, query.status);
      res.status(200).json({ items, extractor: jobService.getExtractorInfo() });
    }),
  );

  router.post(
    '/jobs/analyze',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const body = analyzeJobSchema.parse(req.body);
      const report = await jobService.analyzeJob({
        userId: auth.userId,
        ...body,
      });
      res.status(201).json({ report });
    }),
  );

  router.get(
    '/jobs/:id',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const resumeId =
        typeof req.query.resumeId === 'string' && req.query.resumeId.trim().length > 0
          ? req.query.resumeId.trim()
          : undefined;
      const report = await jobService.getJobMatch(req.params.id ?? '', auth.userId, resumeId);
      res.status(200).json({ report });
    }),
  );

  router.get(
    '/jobs/:id/match',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const resumeId =
        typeof req.query.resumeId === 'string' && req.query.resumeId.trim().length > 0
          ? req.query.resumeId.trim()
          : undefined;
      const report = await jobService.getJobMatch(req.params.id ?? '', auth.userId, resumeId);
      res.status(200).json({ report });
    }),
  );

  router.patch(
    '/jobs/:id',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const body = updateJobSchema.parse(req.body);
      const report = await jobService.updateJob(req.params.id ?? '', auth.userId, body);
      res.status(200).json({ report });
    }),
  );

  router.delete(
    '/jobs/:id',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      await jobService.deleteJob(req.params.id ?? '', auth.userId);
      res.status(204).send();
    }),
  );

  return router;
}
