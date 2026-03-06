/**
 * UPS service code → human-readable name mapping.
 *
 * Covers the most common domestic US and international services.
 * Extend as needed for other regions.
 *
 * Source: UPS Rating API documentation, Service Code table.
 */
export const UPS_SERVICE_NAMES: Record<string, string> = {
  '01': 'UPS Next Day Air',
  '02': 'UPS 2nd Day Air',
  '03': 'UPS Ground',
  '07': 'UPS Worldwide Express',
  '08': 'UPS Worldwide Expedited',
  '11': 'UPS Standard',
  '12': 'UPS 3 Day Select',
  '13': 'UPS Next Day Air Saver',
  '14': 'UPS Next Day Air Early',
  '54': 'UPS Worldwide Express Plus',
  '59': 'UPS 2nd Day Air A.M.',
  '65': 'UPS Saver',
  '82': 'UPS Today Standard',
  '83': 'UPS Today Dedicated Courier',
  '84': 'UPS Today Intercity',
  '85': 'UPS Today Express',
  '86': 'UPS Today Express Saver',
  '96': 'UPS Worldwide Express Freight',
};

/**
 * UPS Rating API request options.
 *
 * Controls whether UPS returns rates for a single service or shops
 * across all eligible services.
 */
export const UPS_REQUEST_OPTION = {
  /** Rate a specific service only */
  RATE: 'Rate',
  /** Shop across all available services */
  SHOP: 'Shop',
  /** Rate a specific service with time-in-transit data */
  RATE_TIME_IN_TRANSIT: 'Ratetimeintransit',
  /** Shop all services with time-in-transit data */
  SHOP_TIME_IN_TRANSIT: 'Shoptimeintransit',
} as const;

