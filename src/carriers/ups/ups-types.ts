/**
 * UPS Rating API external types.
 *
 * These model the UPS JSON schema for rating requests and responses.
 * They are NEVER exported outside the UPS adapter — the mapper
 * translates between these and our domain types.
 *
 * Only the subset needed for this exercise is modeled. The shapes
 * are extensible for future fields (negotiated rates, accessories, etc.).
 */

// ─── Request types ───────────────────────────────────────────────

export interface UpsRateRequest {
  RateRequest: {
    Request: {
      SubVersion?: string;
      TransactionReference?: {
        CustomerContext?: string;
      };
    };
    Shipment: {
      Shipper: UpsShipper;
      ShipTo: UpsShipTo;
      ShipFrom: UpsShipFrom;
      Service?: UpsService;
      Package: UpsPackage[];
      ShipmentRatingOptions?: {
        NegotiatedRatesIndicator?: string;
      };
      PaymentDetails?: {
        ShipmentCharge: Array<{
          Type: string;
          BillShipper: {
            AccountNumber: string;
          };
        }>;
      };
    };
  };
}

export interface UpsShipper {
  Name: string;
  ShipperNumber: string;
  Address: UpsAddress;
}

export interface UpsShipTo {
  Name: string;
  Address: UpsAddress;
}

export interface UpsShipFrom {
  Name: string;
  Address: UpsAddress;
}

export interface UpsAddress {
  AddressLine?: string[];
  City: string;
  StateProvinceCode: string;
  PostalCode: string;
  CountryCode: string;
}

export interface UpsService {
  Code: string;
  Description?: string;
}

export interface UpsPackage {
  PackagingType: {
    Code: string;
    Description?: string;
  };
  Dimensions?: {
    UnitOfMeasurement: { Code: string; Description?: string };
    Length: string;
    Width: string;
    Height: string;
  };
  PackageWeight: {
    UnitOfMeasurement: { Code: string; Description?: string };
    Weight: string;
  };
}

// ─── Response types ──────────────────────────────────────────────

export interface UpsRateResponse {
  RateResponse: {
    Response: {
      ResponseStatus: {
        Code: string;
        Description: string;
      };
      Alert?: Array<{
        Code: string;
        Description: string;
      }>;
      TransactionReference?: {
        CustomerContext?: string;
      };
    };
    RatedShipment: UpsRatedShipment | UpsRatedShipment[];
  };
}

export interface UpsRatedShipment {
  Service: UpsService;
  RatedShipmentAlert?: Array<{
    Code: string;
    Description: string;
  }>;
  BillingWeight: {
    UnitOfMeasurement: { Code: string; Description?: string };
    Weight: string;
  };
  TransportationCharges: UpsCharge;
  ServiceOptionsCharges: UpsCharge;
  TotalCharges: UpsCharge;
  NegotiatedRateCharges?: {
    TotalCharge: UpsCharge;
  };
  GuaranteedDelivery?: {
    BusinessDaysInTransit?: string;
    DeliveryByTime?: string;
  };
  TimeInTransit?: {
    ServiceSummary?: {
      EstimatedArrival?: {
        Arrival?: {
          Date?: string;
          Time?: string;
        };
        BusinessDaysInTransit?: string;
      };
    };
  };
}

export interface UpsCharge {
  CurrencyCode: string;
  MonetaryValue: string;
}

// ─── Error response types ────────────────────────────────────────

export interface UpsErrorResponse {
  response?: {
    errors?: Array<{
      code: string;
      message: string;
    }>;
  };
}

