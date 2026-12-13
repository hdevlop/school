import { Body, Controller, Delete, Get, Params, Post, Put, ResMsg, User, Validate } from '../../../najm';
import { McpTool, ToolGroup } from 'najm-mcp';
import { MaintenanceService } from './MaintenanceService';
import { isAdmin, Can } from '../../../auth';
import type { FleetActor } from '../fleet/FleetExpenseLink';
import { firstUploadedFile, receiptResponse } from '../fleet/TransportReceiptService';
import {
  createMaintenanceDto,
  maintenanceIdParam,
  receiptUploadDto,
  updateMaintenanceDto,
  vehicleIdParam,
  type CreateMaintenanceDto,
  type UpdateMaintenanceDto,
} from './MaintenanceDto';

@ToolGroup('vehicle-maintenance')
@Controller('/maintenance')
export class MaintenanceController {
  constructor(
    private maintenanceService: MaintenanceService,
  ) { }

  @Get()
  @Can('read:maintenance')
  @McpTool({ description: "List the selected year's bus garage visits (entretien · صيانة الحافلات): day, odometer, operations done (vidange, filters, tyres, visite technique…), price and garage, newest first.", readOnly: true })
  @ResMsg('maintenance.success.retrieved')
  async listMaintenances() {
    return this.maintenanceService.getAll();
  }

  @Get('/count')
  @Can('read:maintenance')
  @McpTool({ description: "Count the selected year's bus garage visits", readOnly: true })
  @ResMsg('maintenance.success.retrieved')
  async getMaintenancesCount() {
    return this.maintenanceService.getCount();
  }

  // Live state of every bus, whatever year is selected: its last oil change
  // may be in an earlier year, and a paper expires on a calendar day.
  @Get('/reminders')
  @Can('read:maintenance')
  @McpTool({ description: 'Bus reminders (rappels · تذكيرات): for each bus, the next oil change (vidange) by km and date, and the expiry of its visite technique, insurance and vignette, with overdue and due-soon status, most urgent first.', readOnly: true })
  @ResMsg('maintenance.success.retrieved')
  async getReminders() {
    return this.maintenanceService.getReminders();
  }

  // Names the school typed for its own operations, from every year, so one
  // typed once is a choice for every bus.
  @Get('/custom-operations')
  @Can('read:maintenance')
  @McpTool({ description: "The school's own garage operations (beyond the listed ones such as vidange or filters), most used first, with how many visits name each", readOnly: true })
  @ResMsg('maintenance.success.retrieved')
  async getCustomOperationChoices() {
    return this.maintenanceService.getCustomOperationChoices();
  }

  @Get('/vehicle/:vehicleId')
  @Can('read:maintenance')
  @Validate({ params: vehicleIdParam })
  @McpTool({ description: "One bus's garage visits in the selected year", readOnly: true })
  @ResMsg('maintenance.success.retrieved')
  async getMaintenancesByVehicle(@Params('vehicleId') vehicleId: string) {
    return this.maintenanceService.getByVehicleId(vehicleId);
  }

  @Get('/:id')
  @Can('read:maintenance')
  @Validate({ params: maintenanceIdParam })
  @McpTool({ description: 'Get one garage visit by ID', readOnly: true })
  @ResMsg('maintenance.success.retrieved')
  async getMaintenanceById(@Params('id') id: string) {
    return this.maintenanceService.getById(id);
  }

  // The invoice itself. It is never a generic storage URL: the visit is read
  // in the selected year first, under read:maintenance.
  @Get('/:id/receipt')
  @Can('read:maintenance')
  @Validate({ params: maintenanceIdParam })
  async readReceipt(@Params('id') id: string) {
    const file = await this.maintenanceService.readReceipt(id);
    return receiptResponse(file.bytes, file.mimeType);
  }

  @Post()
  @Can('create:maintenance')
  @Validate(createMaintenanceDto)
  @McpTool({ description: 'Record a bus garage visit: the bus, day, odometer, operations done and price. addToExpenses also records the price as a pending transport expense.', confirm: { level: 'warning', message: 'confirm.vehicleMaintenance.create' } })
  @ResMsg('maintenance.success.created')
  async create(@Body() body: CreateMaintenanceDto, @User() actor: FleetActor) {
    return this.maintenanceService.create(body, actor);
  }

  @Post('/:id/receipt')
  @Can('update:maintenance')
  @Validate({ params: maintenanceIdParam, body: receiptUploadDto })
  @ResMsg('fleet.success.receiptAttached')
  async attachReceipt(@Params('id') id: string, @Body() body: Record<string, unknown>) {
    return this.maintenanceService.attachReceipt(id, firstUploadedFile(body));
  }

  @Put('/:id')
  @Can('update:maintenance')
  @Validate({ params: maintenanceIdParam, body: updateMaintenanceDto })
  @McpTool({ description: 'Update a bus garage visit', confirm: { level: 'warning', message: 'confirm.vehicleMaintenance.update' } })
  @ResMsg('maintenance.success.updated')
  async updateById(@Params('id') id: string, @Body() updateData: UpdateMaintenanceDto, @User() actor: FleetActor) {
    return this.maintenanceService.update(id, updateData, actor);
  }

  @Delete('/:id/receipt')
  @Can('update:maintenance')
  @Validate({ params: maintenanceIdParam })
  @ResMsg('fleet.success.receiptRemoved')
  async removeReceipt(@Params('id') id: string) {
    return this.maintenanceService.removeReceipt(id);
  }

  @Delete('/:id')
  @Can('delete:maintenance')
  @Validate({ params: maintenanceIdParam })
  @McpTool('Delete a bus garage visit')
  @ResMsg('maintenance.success.deleted')
  async deleteById(@Params('id') id: string, @User() actor: FleetActor) {
    return this.maintenanceService.delete(id, actor);
  }

  @Delete()
  @isAdmin()
  @McpTool('Delete all maintenance records')
  @ResMsg('maintenance.success.allDeleted')
  async deleteAll() {
    return this.maintenanceService.deleteAll();
  }
}
