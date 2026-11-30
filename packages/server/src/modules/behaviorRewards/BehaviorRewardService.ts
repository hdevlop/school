import { Service } from '../../najm';
import { pickProps } from '../../shared';
import { rewardTypePoints, type BehaviorRewardCertificatePlace } from '@sms/contracts';
import type { CreateBehaviorRewardDto, UpdateBehaviorRewardDto } from './BehaviorRewardDto';
import { BehaviorRewardRepository } from './BehaviorRewardRepository';
import { BehaviorRewardValidator, type BehaviorRewardActor } from './BehaviorRewardValidator';

const MUTABLE_FIELDS = [
  'studentId',
  'behaviorAt',
  'category',
  'description',
  'rewardType',
  'rewardNote',
] as const;

@Service()
export class BehaviorRewardService {
  constructor(
    private behaviorRewardRepository: BehaviorRewardRepository,
    private behaviorRewardValidator: BehaviorRewardValidator,
  ) {}

  async list() {
    return this.behaviorRewardRepository.getAll();
  }

  async getById(id: string) {
    return this.behaviorRewardValidator.ensureExists(id);
  }

  async create(data: CreateBehaviorRewardDto, actor: BehaviorRewardActor) {
    this.behaviorRewardValidator.ensureBehaviorDate(data.behaviorAt);
    const certificatePlace = this.behaviorRewardValidator.certificatePlaceFor(data.rewardType, data.certificatePlace);
    const student = await this.behaviorRewardValidator.ensureStudentEligible(data.studentId, data.behaviorAt, actor);
    const subjectId = await this.behaviorRewardValidator.subjectFor(data.subjectId);

    return this.behaviorRewardRepository.create({
      studentId: data.studentId,
      behaviorAt: data.behaviorAt,
      category: data.category,
      description: data.description ?? '',
      rewardType: data.rewardType,
      points: rewardTypePoints(data.rewardType),
      rewardNote: data.rewardNote || null,
      certificatePlace: certificatePlace as BehaviorRewardCertificatePlace | null,
      subjectId,
      classId: student.classId,
      sectionId: student.sectionId,
      awardedBy: actor.id,
    });
  }

  async update(id: string, data: UpdateBehaviorRewardDto, actor: BehaviorRewardActor) {
    const existing = await this.behaviorRewardValidator.ensureExists(id);
    this.behaviorRewardValidator.ensureTeacherOwns(existing, actor);

    const updateData: Record<string, unknown> = pickProps(data, MUTABLE_FIELDS);
    if (data.behaviorAt) this.behaviorRewardValidator.ensureBehaviorDate(data.behaviorAt);
    if ('rewardNote' in data) updateData.rewardNote = data.rewardNote || null;
    // A new type brings its points; the same type keeps what the reward was given.
    if (data.rewardType !== undefined && data.rewardType !== existing.rewardType) updateData.points = rewardTypePoints(data.rewardType);
    if ('subjectId' in data) updateData.subjectId = await this.behaviorRewardValidator.subjectFor(data.subjectId);
    if (data.rewardType !== undefined || 'certificatePlace' in data) {
      updateData.certificatePlace = this.behaviorRewardValidator.certificatePlaceFor(
        data.rewardType ?? existing.rewardType,
        'certificatePlace' in data ? data.certificatePlace : existing.certificatePlace,
      );
    }

    // The student or date decides the placement, and the date must stay in the selected year.
    if (data.studentId !== undefined || data.behaviorAt !== undefined) {
      const student = await this.behaviorRewardValidator.ensureStudentEligible(
        data.studentId ?? existing.studentId,
        data.behaviorAt ?? existing.behaviorAt,
        actor,
      );
      updateData.classId = student.classId;
      updateData.sectionId = student.sectionId;
    }

    return this.behaviorRewardRepository.update(id, updateData);
  }

  async delete(id: string, actor: BehaviorRewardActor) {
    const existing = await this.behaviorRewardValidator.ensureExists(id);
    this.behaviorRewardValidator.ensureCanDelete(existing, actor);
    return this.behaviorRewardRepository.delete(id);
  }

  async deleteAll() {
    return this.behaviorRewardRepository.deleteAll();
  }
}
