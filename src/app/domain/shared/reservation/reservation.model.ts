/** A person staying, as registered at check-in (payer first, then companions). */
export interface CheckInTraveler {
    fullName: string;
    documentType: string;
    documentNumber: string;
    /** ISO country code, e.g. CO. */
    nationality: string;
}

export interface Reservation {
    id: string;
    reservationNumber?: number;
    tenantId: string;
    propertyId: string;
    unitId: string;
    guestId: string;
    checkIn: string;
    checkOut: string;
    nights: number;
    source: string;
    status: 'active' | 'pending' | 'finished' | 'confirmed' | 'cancelled';
    guestsCount: number;
    pricePerNight: number;
    totalPrice: number;
    /** Guest-category discount applied at booking (0-100); totalPrice already includes it. */
    discountPercent?: number;
    notes?: string;
    externalReservationId?: string;
    cancelledAt?: string;
    cancellationReason?: string;
    checkInActualAt?: string;
    checkOutActualAt?: string;
    createdAt: string;
    updatedAt: string;
    guestName?: string; 
    room?: string; 
}
