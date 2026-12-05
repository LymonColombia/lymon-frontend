import { CHANNEL_NAMES, HOME_CHANNELS, homeChannel } from './channel';

describe('channel', () => {
  it('keeps the bookings the team typed in apart from direct ones', () => {
    expect(homeChannel('MANUAL')).toBe('mn');
    expect(homeChannel(' manual ')).toBe('mn');
    expect(homeChannel('DIRECT')).toBe('ly');
  });

  it('follows the calendar for every other source', () => {
    expect(homeChannel('AIRBNB')).toBe('ab');
    expect(homeChannel('booking.com')).toBe('bk');
    expect(homeChannel('VRBO')).toBe('ot');
    expect(homeChannel(null)).toBe('ly');
  });

  it('names every channel it lists', () => {
    expect(HOME_CHANNELS.map((c) => CHANNEL_NAMES[c].long)).toEqual(['LyHost directa', 'Manual', 'Airbnb', 'Booking.com', 'Otros canales']);
  });
});
