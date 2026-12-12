-- A mock test (arrêt bilan, وقفة تقويمية): the review test taken in the week
-- before the exam. Its marks are shown but never counted in a student's
-- averages or class rank. A new type only; no row changes.
ALTER TYPE "assessmentType" ADD VALUE IF NOT EXISTS 'mock';
