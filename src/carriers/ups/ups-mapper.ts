import type { RateRequest, RateQuote, Address, Package } from '../../domain/index.js';
import type {
  UpsRateRequest,
  UpsAddress,
  UpsPackage,
  UpsRatedShipment,
} from './ups-types.js';
import { UPS_SERVICE_NAMES } from './ups-constants.js';

/**
 * UPS Mapper — transforms between domain models and UPS API shapes.
 *
 * All UPS-specific formatting decisions are confined here:
 *   - Address field mapping
 *   - Package/weight unit codes
 *   - Service code lookups
 *   - Charge extraction and normalization
 *
 * This class has no side effects and no dependencies on HTTP/auth,
 * making it trivially unit-testable.
 */
export class UpsMapper {
  constructor(private readonly accountNumber: string) {}

  /**
   * Map a domain RateRequest into a UPS RateRequest body.
   */
  toUpsRateRequest(request: RateRequest): UpsRateRequest {
    const upsRequest: UpsRateRequest = {
      RateRequest: {
        Request: {
          SubVersion: '2205',
        },
        Shipment: {
          Shipper: {
            Name: request.origin.company ?? request.origin.name ?? 'Shipper',
            ShipperNumber: this.accountNumber,
            Address: this.toUpsAddress(request.origin),
          },
          ShipTo: {
            Name: request.destination.name ?? request.destination.company ?? 'Recipient',
            Address: this.toUpsAddress(request.destination),
          },
          ShipFrom: {
            Name: request.origin.company ?? request.origin.name ?? 'Shipper',
            Address: this.toUpsAddress(request.origin),
          },
          Package: request.packages.map((pkg) => this.toUpsPackage(pkg)),
          ShipmentRatingOptions: {
            NegotiatedRatesIndicator: '',
          },
          PaymentDetails: {
            ShipmentCharge: [
              {
                Type: '01',
                BillShipper: {
                  AccountNumber: this.accountNumber,
                },
              },
            ],
          },
        },
      },
    };

    // If a specific service was requested, include it
    if (request.serviceCode) {
      upsRequest.RateRequest.Shipment.Service = {
        Code: request.serviceCode,
      };
    }

    return upsRequest;
  }

  /**
   * Map a UPS RatedShipment into a domain RateQuote.
   */
  fromUpsRatedShipment(shipment: UpsRatedShipment): RateQuote {
    const serviceCode = shipment.Service.Code;
    const serviceName =
      UPS_SERVICE_NAMES[serviceCode] ?? `UPS Service ${serviceCode}`;

    // Prefer negotiated rates when available
    const hasNegotiated = !!shipment.NegotiatedRateCharges?.TotalCharge;
    const totalCharge = hasNegotiated
      ? shipment.NegotiatedRateCharges!.TotalCharge
      : shipment.TotalCharges;

    const quote: RateQuote = {
      carrier: 'UPS',
      serviceName,
      serviceCode,
      currency: totalCharge.CurrencyCode,
      totalPrice: parseFloat(totalCharge.MonetaryValue),
      basePrice: parseFloat(shipment.TransportationCharges.MonetaryValue),
      isNegotiatedRate: hasNegotiated,
    };

    // Extract delivery estimate if available
    const guaranteed = shipment.GuaranteedDelivery;
    if (guaranteed?.BusinessDaysInTransit) {
      quote.transitDays = parseInt(guaranteed.BusinessDaysInTransit, 10);
    }

    const timeInTransit =
      shipment.TimeInTransit?.ServiceSummary?.EstimatedArrival;
    if (timeInTransit?.Arrival?.Date) {
      quote.estimatedDeliveryDate = timeInTransit.Arrival.Date;
    }
    if (timeInTransit?.BusinessDaysInTransit && !quote.transitDays) {
      quote.transitDays = parseInt(timeInTransit.BusinessDaysInTransit, 10);
    }

    // Collect alerts as warnings
    if (shipment.RatedShipmentAlert?.length) {
      quote.warnings = shipment.RatedShipmentAlert.map(
        (a) => `${a.Code}: ${a.Description}`,
      );
    }

    return quote;
  }

  // ─── Private helpers ─────────────────────────────────────────

  private toUpsAddress(address: Address): UpsAddress {
    const lines = [address.addressLine1];
    if (address.addressLine2) lines.push(address.addressLine2);

    return {
      AddressLine: lines,
      City: address.city,
      StateProvinceCode: address.stateCode,
      PostalCode: address.postalCode,
      CountryCode: address.countryCode,
    };
  }

  private toUpsPackage(pkg: Package): UpsPackage {
    const upsPackage: UpsPackage = {
      PackagingType: {
        Code: pkg.packagingType === 'CUSTOM' ? '02' : pkg.packagingType,
        Description: 'Package',
      },
      PackageWeight: {
        UnitOfMeasurement: {
          Code: pkg.weightUnit,
          Description: pkg.weightUnit === 'LBS' ? 'Pounds' : 'Kilograms',
        },
        Weight: pkg.weight.toFixed(1),
      },
    };

    if (pkg.dimensions) {
      upsPackage.Dimensions = {
        UnitOfMeasurement: {
          Code: pkg.dimensions.unit,
          Description: pkg.dimensions.unit === 'IN' ? 'Inches' : 'Centimeters',
        },
        Length: pkg.dimensions.length.toFixed(1),
        Width: pkg.dimensions.width.toFixed(1),
        Height: pkg.dimensions.height.toFixed(1),
      };
    }

    return upsPackage;
  }
}

