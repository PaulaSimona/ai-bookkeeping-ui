// CON-8c (AM-574) — what the side menu shows only to the owner of a company
// with construction on, on a server that has the schedule. It asks for
// nothing of its own: the answer is the shared settings read of "Estimates".
import type { FC, ReactNode } from 'react';
import { useScheduleMenu } from '@/hooks/useConstructionStatus';

export const WhenSchedule: FC<{ children: ReactNode }> = ({ children }) => (useScheduleMenu() ? <>{children}</> : null);
