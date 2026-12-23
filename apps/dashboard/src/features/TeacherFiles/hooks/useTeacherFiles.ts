'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addTeacherFileApi, createLessonApi, getTeacherFilesApi, removeTeacherFileApi, renameTeacherFileApi } from '@/services/teacherFileApi';

const TEACHER_FILES_KEY = ['teacher-files'] as const;

/** The files kept in the « Divers » folders the account may open. */
export function useTeacherFiles(enabled = true) {
  const client = useQueryClient();
  const onSuccess = () => client.invalidateQueries({ queryKey: TEACHER_FILES_KEY });
  return {
    list: useQuery({ queryKey: TEACHER_FILES_KEY, queryFn: getTeacherFilesApi, enabled }),
    add: useMutation({ mutationFn: addTeacherFileApi, onSuccess }),
    createLesson: useMutation({ mutationFn: createLessonApi, onSuccess }),
    rename: useMutation({ mutationFn: renameTeacherFileApi, onSuccess }),
    remove: useMutation({ mutationFn: removeTeacherFileApi, onSuccess }),
  };
}
