# Business Logic Documentation

## Overview
This is a wholesale/retail business management system where the admin acts as a middleman between suppliers and customers.

## Core Business Flow

### 1. Purchase Flow (Admin → Supplier)
- **Action**: Admin purchases products from suppliers
- **Payment**: Always on **CREDIT** (not cash)
- **Status**: Purchase is recorded but bill is NOT generated immediately
- **Bill Generation Rule**: Purchase bill is generated **ONLY after all products from that purchase are fully sold**
- **Current Implementation**: ✅ Purchase creation exists, but bills are generated immediately (needs fix)

### 2. Sales Flow (Admin → Customer)
- **Action**: Admin sells purchased products to customers
- **Payment**: Can be **CREDIT** or **FULL CASH**
- **Bill Status**: Sales bill is **DRAFTED** (not finalized) on the day of purchase
- **Bill Finalization**: Sales bill is finalized/confirmed on the **NEXT DAY** after purchase
- **Current Implementation**: ✅ Sales creation exists, but bills are finalized immediately (needs fix)

### 3. Stock Management (End of Day)
- **Action**: At shop closing, unsold products are moved to stocks
- **Purpose**: Track remaining inventory from the day
- **Next Day**: Stock products are sold the next day
- **Current Implementation**: ❌ No automatic end-of-day stock movement (needs implementation)

### 4. Collection Flow (Weekly)
- **Action**: Admin collects customer credit payments weekly
- **Recording**: Collections are recorded in the Collection page
- **Purpose**: Track credit recovery from customers
- **Current Implementation**: ✅ Collection page exists and works

## Business Rules Summary

| Rule | Description | Status |
|------|-------------|--------|
| Purchase Bills | Generated only after full sales of supplier products | ❌ Needs Fix |
| Sales Bills | Drafted on purchase day, finalized next day | ❌ Needs Fix |
| Stock Movement | Unsold products moved to stocks at end of day | ❌ Needs Implementation |
| Collections | Weekly credit collection from customers | ✅ Working |
| Credit Management | Track both supplier credit (purchases) and customer credit (sales) | ✅ Working |

## Required Changes

### Priority 1: Sales Bill Drafting System
- Add "draft" status to sales invoices created today
- Add functionality to finalize drafts next day
- Prevent editing of finalized bills

### Priority 2: Purchase Bill Generation Logic
- Track which products from each purchase have been sold
- Generate purchase bill only when all products are sold
- Link sales to original purchases for tracking

### Priority 3: End-of-Day Stock Movement
- Create automated process to move unsold products to stocks
- Track which products were sold vs. moved to stock
- Make stock products available for next day sales

### Priority 4: Stock-to-Sales Integration
- Allow selling from stock inventory
- Track stock depletion when products are sold
- Update stock quantities automatically

## Data Flow Diagram

```
Supplier → [Purchase on Credit] → Admin → [Products in Inventory]
                                                      ↓
                                    [End of Day] → [Unsold → Stocks]
                                                      ↓
                                    [Next Day] → [Sell from Stocks]
                                                      ↓
Admin → [Sales to Customer] → [Credit/Cash] → [Draft Bill Today]
                                                      ↓
                                    [Next Day] → [Finalize Bill]
                                                      ↓
                                    [Weekly] → [Collection Page]
```

## Technical Implementation Notes

1. **Invoice Model**: Already has `status: 'draft'` enum value
2. **Purchase Model**: Needs tracking of sold quantities per purchase
3. **Stock Model**: Exists but needs integration with sales/purchases
4. **Collection Model**: ✅ Already implemented and working

