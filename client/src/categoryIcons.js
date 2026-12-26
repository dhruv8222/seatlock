import {
  BookOpen, CalendarDays, Code, Compass, Drama, Flag, GraduationCap, Mic,
  Music, PartyPopper, Presentation, Sparkles, Trophy, Users, Wrench,
} from 'lucide-react';

// The icon drawn for each event category (also used when an event has no cover).
export const CATEGORY_ICONS = {
  convocation: GraduationCap,
  summit_conference: Presentation,
  guest_lecture: Mic,
  workshop: Wrench,
  seminar: BookOpen,
  meeting: Users,
  cultural: Drama,
  social: PartyPopper,
  music_night: Music,
  fest: Sparkles,
  sports: Trophy,
  hackathon: Code,
  club_event: Flag,
  orientation: Compass,
  other: CalendarDays,
};
