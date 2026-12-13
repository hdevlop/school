import { Body, Controller, Delete, Get, Params, Post, Put, ResMsg, User, Validate } from '../../../najm';
import { McpTool, ToolGroup } from 'najm-mcp';
import { RefuelService } from './RefuelService';
import { canAccessRefuel, canAccessAllRefuels, canUpdateRefuel, canCreateRefuel, canDeleteRefuel } from './RefuelGuards';
import { isAdmin } from '../../../auth';
import type { FleetActor } from '../fleet/FleetExpenseLink';
import { firstUploadedFile, receiptResponse } from '../fleet/TransportReceiptService';
import {
  createRefuelDto,
  createRefuelsBulkDto,
  dateParam,
  driverIdParam,
  refuelIdParam,
  refuelReceiptUploadDto,
  updateRefuelDto,
  vehicleIdParam,
  voucherNumberParam,
  type CreateRefuelDto,
  type UpdateRefuelDto,
} from './RefuelDto';

@ToolGroup('vehicle-refuels')
@Controller('/refuels')
export class RefuelController {
  constructor(private refuelService: RefuelService) { }

  @Get()
  @canAccessAllRefuels()
  @McpTool({ description: 'List all refuel records', readOnly: true })
  @ResMsg('refuels.success.retrieved')
  async getRefuels() {
    return this.refuelService.getAll();
  }

  @Get('/count')
  @canAccessAllRefuels()
  @McpTool({ description: 'Get refuel record count', readOnly: true })
  @ResMsg('refuels.success.retrieved')
  async getCount() {
    return this.refuelService.getCount();
  }

  @Get('/recent')
  @canAccessAllRefuels()
  @McpTool({ description: 'List recent refuel records', readOnly: true })
  @ResMsg('refuels.success.retrieved')
  async getRecentRecords() {
    return this.refuelService.getRecentRecords();
  }

  @Get('/today')
  @canAccessAllRefuels()
  @McpTool({ description: "List today's refuel records", readOnly: true })
  @ResMsg('refuels.success.retrieved')
  async getTodayRecords() {
    return this.refuelService.getTodayRecords();
  }

  @Get('/voucher/:voucherNumber')
  @canAccessAllRefuels()
  @Validate({ params: voucherNumberParam })
  @McpTool({ description: 'Get a refuel by voucher number', readOnly: true })
  @ResMsg('refuels.success.retrieved')
  async getByVoucherNumber(@Params('voucherNumber') voucherNumber: string) {
    return this.refuelService.getByVoucherNumber(voucherNumber);
  }

  @Get('/date/:date')
  @canAccessAllRefuels()
  @Validate({ params: dateParam })
  @McpTool({ description: 'Get refuels by date', readOnly: true })
  @ResMsg('refuels.success.retrieved')
  async getByDate(@Params('date') date: string) {
    return this.refuelService.getByDate(date);
  }

  @Get('/vehicle/:vehicleId')
  @canAccessAllRefuels()
  @Validate({ params: vehicleIdParam })
  @McpTool({ description: 'Get refuels by vehicle', readOnly: true })
  @ResMsg('refuels.success.retrieved')
  async getByVehicleId(@Params('vehicleId') vehicleId: string) {
    return this.refuelService.getByVehicleId(vehicleId);
  }

  @Get('/driver/:driverId')
  @canAccessAllRefuels()
  @Validate({ params: driverIdParam })
  @McpTool({ description: 'Get refuels by driver', readOnly: true })
  @ResMsg('refuels.success.retrieved')
  async getByDriverId(@Params('driverId') driverId: string) {
    return this.refuelService.getByDriverId(driverId);
  }

  @Get('/:id')
  @canAccessRefuel()
  @Validate({ params: refuelIdParam })
  @McpTool({ description: 'Get a refuel by ID', readOnly: true })
  @ResMsg('refuels.success.retrieved')
  async getRefuelById(@Params('id') id: string) {
    return this.refuelService.getById(id);
  }

  // The ticket itself, read in the selected year under read:refuel.
  @Get('/:id/receipt')
  @canAccessRefuel()
  @Validate({ params: refuelIdParam })
  async readReceipt(@Params('id') id: string) {
    const file = await this.refuelService.readReceipt(id);
    return receiptResponse(file.bytes, file.mimeType);
  }

  @Post()
  @canCreateRefuel()
  @Validate(createRefuelDto)
  @McpTool({ description: 'Record a bus fill-up (gasoil · تعبئة الوقود): the bus, day, litres, price, odometer and voucher. addToExpenses also records the price as a pending transport expense.', confirm: { level: 'warning', message: 'confirm.vehicleRefuels.create' } })
  @ResMsg('refuels.success.created')
  async create(@Body() body: CreateRefuelDto, @User() actor: FleetActor) {
    return this.refuelService.create(body, actor);
  }

  @Post('/:id/receipt')
  @canUpdateRefuel()
  @Validate({ params: refuelIdParam, body: refuelReceiptUploadDto })
  @ResMsg('fleet.success.receiptAttached')
  async attachReceipt(@Params('id') id: string, @Body() body: Record<string, unknown>) {
    return this.refuelService.attachReceipt(id, firstUploadedFile(body));
  }

  @Delete('/:id/receipt')
  @canUpdateRefuel()
  @Validate({ params: refuelIdParam })
  @ResMsg('fleet.success.receiptRemoved')
  async removeReceipt(@Params('id') id: string) {
    return this.refuelService.removeReceipt(id);
  }

  @Post('/seed')
  @isAdmin()
  @Validate(createRefuelsBulkDto)
  @ResMsg('refuels.success.seeded')
  async seedRefuels(@Body() body: CreateRefuelDto[]) {
    return this.refuelService.seedDemoRefuels(body);
  }

  @Put('/:id')
  @canUpdateRefuel()
  @Validate({ params: refuelIdParam, body: updateRefuelDto })
  @McpTool({ description: 'Update a refuel record', confirm: { level: 'warning', message: 'confirm.vehicleRefuels.update' } })
  @ResMsg('refuels.success.updated')
  async update(@Params('id') id: string, @Body() body: UpdateRefuelDto, @User() actor: FleetActor) {
    return this.refuelService.update(id, body, actor);
  }

  @Delete('/:id')
  @canDeleteRefuel()
  @Validate({ params: refuelIdParam })
  @McpTool('Delete a refuel record')
  @ResMsg('refuels.success.deleted')
  async deleteById(@Params('id') id: string, @User() actor: FleetActor) {
    return this.refuelService.delete(id, actor);
  }

  @Delete()
  @isAdmin()
  @McpTool('Delete all refuel records')
  @ResMsg('refuels.success.allDeleted')
  async deleteAll() {
    return this.refuelService.deleteAll();
  }

  @Get('/analytics/consumption')
  @canAccessAllRefuels()
  @McpTool({ description: 'Get fuel consumption analytics', readOnly: true })
  @ResMsg('refuels.success.retrieved')
  async getFuelConsumptionAnalytics() {
    return this.refuelService.getFuelConsumptionAnalytics();
  }

  @Get('/analytics/efficiency')
  @canAccessAllRefuels()
  @McpTool({ description: 'Get fuel efficiency report', readOnly: true })
  @ResMsg('refuels.success.retrieved')
  async getFuelEfficiencyReport() {
    return this.refuelService.getFuelEfficiencyReport();
  }

  @Get('/analytics/costs')
  @canAccessAllRefuels()
  @McpTool({ description: 'Get fuel cost analysis', readOnly: true })
  @ResMsg('refuels.success.retrieved')
  async getFuelCostAnalysis() {
    return this.refuelService.getFuelCostAnalysis();
  }

  @Get('/analytics/summary')
  @canAccessAllRefuels()
  @McpTool({ description: 'Get fuel summary', readOnly: true })
  @ResMsg('refuels.success.retrieved')
  async getFuelSummary() {
    return this.refuelService.getFuelSummary();
  }

  @Get('/vehicle/:vehicleId/efficiency')
  @canAccessAllRefuels()
  @Validate({ params: vehicleIdParam })
  @McpTool({ description: 'Get vehicle fuel efficiency', readOnly: true })
  @ResMsg('refuels.success.retrieved')
  async getVehicleFuelEfficiency(@Params('vehicleId') vehicleId: string) {
    return this.refuelService.getVehicleFuelEfficiency(vehicleId);
  }

  @Get('/vehicle/:vehicleId/costs')
  @canAccessAllRefuels()
  @Validate({ params: vehicleIdParam })
  @McpTool({ description: 'Get vehicle fuel costs', readOnly: true })
  @ResMsg('refuels.success.retrieved')
  async getVehicleFuelCosts(@Params('vehicleId') vehicleId: string) {
    return this.refuelService.getVehicleFuelCosts(vehicleId);
  }

  @Get('/trends/monthly')
  @canAccessAllRefuels()
  @McpTool({ description: 'Get monthly fuel trends', readOnly: true })
  @ResMsg('refuels.success.retrieved')
  async getMonthlyFuelTrends() {
    return this.refuelService.getMonthlyFuelTrends();
  }

  @Get('/driver/:driverId/stats')
  @canAccessAllRefuels()
  @Validate({ params: driverIdParam })
  @McpTool({ description: 'Get driver refuel statistics', readOnly: true })
  @ResMsg('refuels.success.retrieved')
  async getDriverRefuelStats(@Params('driverId') driverId: string) {
    return this.refuelService.getDriverRefuelStats(driverId);
  }
}
