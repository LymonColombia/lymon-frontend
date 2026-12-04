import { Channel, channelOf } from '@/presentation/tenant/features/reservations/components/reservation-calendar/calendar.utils';

/** The calendar's channels plus `mn`: a booking the team typed in, told apart from a direct LyHost one. */
export type HomeChannel = Channel | 'mn';

export const CHANNEL_NAMES: Readonly<Record<HomeChannel, { label: string; long: string }>> = {
  ly: { label: 'LyHost', long: 'LyHost directa' },
  mn: { label: 'Manual', long: 'Manual' },
  ab: { label: 'Airbnb', long: 'Airbnb' },
  bk: { label: 'Booking.com', long: 'Booking.com' },
  ot: { label: 'Otros', long: 'Otros canales' },
};

/** The order channels are listed in, direct ones first. */
export const HOME_CHANNELS: readonly HomeChannel[] = ['ly', 'mn', 'ab', 'bk', 'ot'];

/** Like the calendar's channel, with the bookings the team typed in kept apart from direct ones. */
export function homeChannel(source: string | undefined | null): HomeChannel {
  return (source ?? '').trim().toUpperCase() === 'MANUAL' ? 'mn' : channelOf(source);
}
