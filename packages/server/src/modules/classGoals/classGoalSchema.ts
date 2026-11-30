import { check, integer, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

import { usersTable as users } from '../../auth';
import { idField, timestamps } from '../../database/shared';
import { academicYears } from '../academicYears/AcademicYearSchema';
import { sectionRef } from '../sections/sectionSchema';

/**
 * A section's class goal for one period of a school year: the stars the whole
 * class aims for and the prize it wins. Its teacher sets it once; whoever
 * prints the star chart (a secretary, say) finds it there. One per section,
 * year and period (`month:YYYY-MM`, `semester:1|2` or `year`).
 *
 * The prize is an idea from CLASS_GOAL_PRIZE_IDEA_VALUES, printed in the
 * sheet's language, or the words the teacher typed; never both.
 */
export const classRewardGoals = pgTable('class_reward_goals', {
  id: idField(),
  academicYearId: text('academic_year_id').notNull().references(() => academicYears.id, { onDelete: 'restrict' }),
  sectionId: sectionRef('cascade'),
  period: text('period').notNull(),
  goal: integer('goal').notNull(),
  prize: text('prize'),
  prizeIdea: text('prize_idea'),
  setBy: text('set_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
}, (table) => [
  uniqueIndex('class_reward_goals_section_period_idx').on(table.academicYearId, table.sectionId, table.period),
  check('class_reward_goals_goal_check', sql`${table.goal} >= 1 AND ${table.goal} <= 9999`),
  check('class_reward_goals_period_check', sql`${table.period} ~ '^(month:[0-9]{4}-(0[1-9]|1[0-2])|semester:[12]|year)$'`),
  check('class_reward_goals_prize_check', sql`${table.prize} IS NULL OR ${table.prizeIdea} IS NULL`),
]);

export type ClassRewardGoal = typeof classRewardGoals.$inferSelect;
export type NewClassRewardGoal = typeof classRewardGoals.$inferInsert;
