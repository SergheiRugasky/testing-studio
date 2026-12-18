import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HubConnection, HubConnectionBuilder, LogLevel } from '@microsoft/signalr';
import { StudioApi } from './core/studio-api';
import { CommandRequest, EngineConfig, JobSnapshot, RunDetail, RunOverview, activeJob, latestChecks } from './core/models';
import { runEvidence, stagesFor, stepPhase, type StageId } from './core/workspace';
import { downloadReport } from './core/report';
import { browserPickerAvailable, pickDirectory, assertNewDirectory, deliverProject } from './core/project-delivery';

type View = 'tests' | 'mutations' | 'reviews' | 'architecture' | 'execution' | 'spec';

@Component({
  selector: 'studio-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent implements OnInit, OnDestroy {
  private readonly api = inject(StudioApi);
  private hub?: HubConnection;
  private poll?: ReturnType<typeof setInterval>;
  private destroyed = false;
  private selection = 0;

  readonly config = signal<EngineConfig | null>(null);
  readonly runs = signal<RunOverview[]>([]);
  readonly selected = signal<RunDetail | null>(null);
  readonly job = signal<JobSnapshot | null>(null);
  readonly view = signal<View>('tests');
  readonly configuring = signal(false);
  readonly selectedStage = signal<StageId>('validate');
  readonly selectedTestId = signal('');
  readonly stepPhase = stepPhase;
  readonly connection = signal('Connecting');
  readonly error = signal('');
  readonly busy = signal(false);
  readonly loading = signal(true);
  readonly model = signal('');
  readonly reviewModel = signal('');
  readonly requirement = signal('');
  readonly destination = signal('');
  readonly plannedRunId = signal(this.newRunId());
  readonly checkingDestination = signal(false);
  readonly browsingDestination = signal(false);
  readonly browserFolder = signal<FileSystemDirectoryHandle | null>(null);
  readonly pickerAvailable = browserPickerAvailable();
  readonly delivering = signal(false);
  readonly deliveryNotice = signal('');
  private pendingDelivery?: {jobId: string; runId: string; folder: FileSystemDirectoryHandle};
  readonly destinationError = signal('');
  readonly destinationPreview = signal('');
  readonly validatedRunId = signal('');
  readonly destinationReady = computed(() => !this.destination() || (!!this.destinationPreview() && this.validatedRunId()===this.outputRunId()));
  readonly outputRunId = computed(() => this.configuring() ? this.plannedRunId() : this.selected()?.id ?? '');
  readonly defaultOutput = computed(() => {
    const root=this.config()?.enginePath??'';
    const separator=root.includes('\\')?'\\':'/';
    return [root,'artifacts','exports','default',this.outputRunId()].join(separator);
  });
  private newRunId(): string { return new Date().toISOString().replace(/[:.]/g,'-'); }
  private destinationKey(): string { return 'testing-studio:output:'+this.config()?.enginePath; }
  openNewRun(): void {
    this.plannedRunId.set(this.newRunId());
    this.destinationPreview.set('');
    this.destinationError.set('');
    this.configuring.set(true);
  }
  changeDestination(value: string): void {
    this.browserFolder.set(null);
    this.destination.set(value);
    this.destinationPreview.set('');
    this.destinationError.set('');
  }
  resetDestination(): void {
    this.changeDestination('');
    try { localStorage.removeItem(this.destinationKey()); } catch { /* optional browser storage */ }
  }
  async browseDestination(): Promise<void> {
    if(this.checkingDestination())return;
    this.browsingDestination.set(true);
    this.checkingDestination.set(true);
    this.destinationError.set('');
    try {
      const folder=await pickDirectory();
      this.changeDestination('');
      this.browserFolder.set(folder);
    } catch(error) {
      if(!(error instanceof DOMException&&error.name==='AbortError'))this.destinationError.set(this.errorMessage(error));
    } finally { this.browsingDestination.set(false); this.checkingDestination.set(false); }
  }
  async checkDestination(): Promise<boolean> {
    const value=this.destination();
    const id=this.outputRunId();
    this.destinationPreview.set('');
    this.destinationError.set('');
    const folder=this.browserFolder();
    if(folder){
      try { await assertNewDirectory(folder,id); return true; }
      catch(error) { this.destinationError.set(this.errorMessage(error)); return false; }
    }
    if(!value)return true;
    if(this.checkingDestination()||!id)return false;
    this.checkingDestination.set(true);
    try {
      const result=await this.api.validateDestination(value,id);
      if(this.destination()!==value||this.outputRunId()!==id)return false;
      this.destination.set(result.directory);
      this.destinationPreview.set(result.output);
      this.validatedRunId.set(id);
      return true;
    } catch(error) {
      this.destinationError.set(this.errorMessage(error));
      return false;
    } finally { this.checkingDestination.set(false); }
  }
  readonly slowMo = signal(600);
  readonly spec = signal<string | null>(null);
  readonly specLoading = signal(false);
  readonly search = signal('');
  readonly running = computed(() => activeJob(this.job())||this.delivering());
  readonly filteredRuns = computed(() => {
    const term = this.search().trim().toLowerCase();
    return this.runs().filter(run => !term || [run.id,run.status,run.mode,run.model].some(v=>v?.toLowerCase().includes(term)));
  });
  readonly checks = computed(() => {
    const detail=this.selected();
    return detail?latestChecks(detail.summary):undefined;
  });
  readonly evidence = computed(() => {
    const summary = this.selected()?.summary;
    return summary ? runEvidence(summary) : undefined;
  });
  readonly stages = computed(() => {
    const summary = this.selected()?.summary;
    return summary ? stagesFor(summary) : [];
  });
  readonly stage = computed(() => this.stages().find(x=>x.id===this.selectedStage()));
  readonly tests = computed(() => {
    const evidence = this.evidence();
    return (evidence?.plan?.cases??[]).map(plan=>({
      ...plan,steps:evidence?.suite?.cases.find(item=>item.id===plan.id)?.steps??[],
      result:evidence?.checks?.baseline.find(item=>item.id===plan.id),
      mutations:evidence?.checks?.mutations.filter(item=>item.id===plan.id)??[]
    }));
  });
  readonly inspectedTest = computed(() => this.tests().find(x=>x.id===this.selectedTestId())??this.tests()[0]);
  readonly architecture = computed(() => this.selected()?.summary.architecture ?? this.selected()?.summary.suiteAttempts?.at(-1)?.architecture);
  readonly dependencies = computed(() => Object.entries(this.selected()?.summary.dependencies ?? this.selected()?.summary.suiteAttempts?.at(-1)?.dependencies ?? {}));
  readonly mutations = computed(() => this.checks()?.mutations??[]);
  readonly baselineLabel = computed(() => {
    const c=this.checks();
    return c?.baseline.length?c.baseline.filter(x=>x.passed).length+'/'+c.baseline.length:'Not run';
  });
  readonly mutationLabel = computed(() => {
    const c=this.checks();
    return c?.mutations.length?c.mutations.filter(x=>x.killed).length+'/'+c.mutations.length:'Not run';
  });

  async ngOnInit(): Promise<void> {
    await this.initialize();
    if (this.destroyed) return;
    this.poll=setInterval(()=>void this.pollState(),5000);
    this.hub=new HubConnectionBuilder().withUrl('/hubs/jobs')
      .withAutomaticReconnect().configureLogging(LogLevel.Warning).build();
    this.hub.on('JobUpdated',(snapshot: JobSnapshot)=>this.receiveJob(snapshot));
    this.hub.onreconnecting(()=>this.connection.set('Reconnecting'));
    this.hub.onreconnected(()=>{this.connection.set('Live');void this.pollState();});
    this.hub.onclose(()=>this.connection.set('Polling'));
    try {
      await this.hub.start();
      if (!this.destroyed) this.connection.set('Live');
    } catch { if (!this.destroyed) this.connection.set('Polling'); }
  }

  ngOnDestroy(): void {
    this.destroyed=true;
    if(this.poll)clearInterval(this.poll);
    void this.hub?.stop();
  }

  async initialize(): Promise<void> {
    this.loading.set(true);
    try {
      const config=await this.api.config();
      const previousRoot=this.config()?.enginePath;
      this.config.set(config);
      if(previousRoot!==config.enginePath){
        try { this.changeDestination(localStorage.getItem(this.destinationKey())??''); } catch { /* optional browser storage */ }
      }
      if (!this.model()) this.model.set(config.models[0]??'');
      if (!this.reviewModel()) this.reviewModel.set(config.models[0]??'');
      await this.refreshRuns();
      const current=await this.api.current();
      if(current)this.receiveJob(current);
      this.error.set('');
    } catch(error) { this.error.set(this.errorMessage(error)); }
    finally { this.loading.set(false); }
  }

  async refreshRuns(preferLatest = false): Promise<void> {
    try {
      const list=await this.api.runs();
      this.runs.set(list);
      const id=preferLatest?list[0]?.id:this.selected()?.id??list[0]?.id;
      if(id)await this.selectRun(id);
      else this.selected.set(null);
    } catch(error) { this.error.set(this.errorMessage(error)); }
  }

  openRun(id: string): void {
    this.configuring.set(false);
    this.destinationPreview.set('');
    this.destinationError.set('');
    this.selectedStage.set('validate');
    this.selectedTestId.set('');
    this.setView('tests');
    void this.selectRun(id);
  }

  openStage(): void {
    const stage = this.selectedStage();
    this.setView(stage==='validate'?'mutations':stage==='plan'?'tests':stage==='architecture'?'architecture':'reviews');
  }

  async selectRun(id: string): Promise<void> {
    const version=++this.selection;
    this.spec.set(null);
    this.specLoading.set(false);
    try {
      const detail=await this.api.detail(id);
      if(version!==this.selection)return;
      if(this.selected()?.id!==detail.id)this.selectedTestId.set('');
      this.selected.set(detail);
      if(this.view()==='spec')void this.loadSpec();
    } catch(error) { if(version===this.selection)this.error.set(this.errorMessage(error)); }
  }

  setView(view: View): void {
    this.view.set(view);
    if(view==='spec')void this.loadSpec();
  }

  async loadSpec(): Promise<void> {
    const detail=this.selected();
    if(!detail?.hasSpec||this.specLoading())return;
    const version=this.selection;
    this.specLoading.set(true);
    try {
      const text=await this.api.spec(detail.id);
      if(version===this.selection)this.spec.set(text);
    } catch(error) { if(version===this.selection)this.error.set(this.errorMessage(error)); }
    finally { if(version===this.selection)this.specLoading.set(false); }
  }

  async generate(): Promise<void> {
    if(!this.configuring()||!this.destinationReady()||!await this.checkDestination()||!this.configuring())return;
    await this.start({operation:'generate',model:this.model()||undefined,
      reviewModel:this.reviewModel()||undefined,requirement:this.requirement().trim()||undefined,destination:this.destination()||undefined,plannedRunId:this.plannedRunId()});
  }

  async selfTest(): Promise<void> { if(!this.configuring()||!this.destinationReady()||!await this.checkDestination()||!this.configuring())return; await this.start({operation:'self-test',destination:this.destination()||undefined,plannedRunId:this.plannedRunId()}); }

  async replay(headed: boolean): Promise<void> {
    const run=this.selected();
    if(run?.summary.status!=='accepted')return;
    await this.start({operation:'replay',runId:run.id,headed,slowMo:headed?this.slowMo():0});
  }

  async exportSpec(): Promise<void> {
    const run=this.selected();
    if(run?.summary.status==='accepted'&&this.destinationReady()&&await this.checkDestination()&&this.selected()?.id===run.id)await this.start({operation:'export',runId:run.id,destination:this.destination()||undefined});
  }

  async start(command: CommandRequest): Promise<void> {
    if(this.running()||this.busy()||!this.config()?.engineAvailable)return;
    this.busy.set(true);
    this.error.set('');
    this.deliveryNotice.set('');
    const folder=command.operation==='replay'?null:this.browserFolder();
    this.configuring.set(false);
    this.view.set('execution');
    try {
      const snapshot=await this.api.start(command);
      const runId=command.runId??command.plannedRunId;
      if(folder&&runId)this.pendingDelivery={jobId:snapshot.id,runId,folder};
      this.receiveJob(snapshot);
      const current=this.job();
      if(current)void this.completeDelivery(current);
    }
    catch(error) { this.error.set(this.errorMessage(error)); }
    finally { this.busy.set(false); }
  }

  async cancel(): Promise<void> {
    const id=this.job()?.id;
    if(!id)return;
    try { await this.api.cancel(id); await this.pollState(); }
    catch(error) { this.error.set(this.errorMessage(error)); }
  }

  async htmlReport(): Promise<void> {
    const detail=this.selected();
    if(!detail)return;
    try {
      const spec=detail.hasSpec?(this.spec()??await this.api.spec(detail.id)):null;
      downloadReport(detail,spec);
    } catch(error) { this.error.set(this.errorMessage(error)); }
  }

  runDate(id: string): string {
    return id.slice(0,10)+' '+id.slice(11,19).replace(/-/g,':')+' UTC';
  }
  shortModel(model?: string | null): string { return model?.split('/').at(-1)??'Reference suite'; }
  actionValue(value?: string | string[]): string { return value===undefined?'':JSON.stringify(value); }
  formatSeconds(ms: number): string { return (ms/1000).toFixed(1)+' s'; }

  private async pollState(): Promise<void> {
    if(this.destroyed)return;
    try {
      if(!this.config()?.engineAvailable)this.config.set(await this.api.config());
      const job=await this.api.current();
      if(job)this.receiveJob(job);
      if(this.connection()==='Disconnected')this.connection.set('Polling');
    } catch { this.connection.set('Disconnected'); }
  }

  private receiveJob(snapshot: JobSnapshot): void {
    if(this.destroyed)return;
    const previous=this.job();
    if(previous?.id===snapshot.id&&previous.revision>snapshot.revision)return;
    if(previous&&previous.id!==snapshot.id&&previous.started>snapshot.started)return;
    this.job.set(snapshot);
    void this.completeDelivery(snapshot);
    if(snapshot.state==='completed'&&snapshot.destination&&snapshot.exitCode===0){
      try { localStorage.setItem(this.destinationKey(),snapshot.destination); } catch { /* optional browser storage */ }
    }
    if(!activeJob(snapshot)&&(previous?.id!==snapshot.id||activeJob(previous))){
      void this.refreshRuns(snapshot.operation==='generate'||snapshot.operation==='self-test');
    }
  }

  private async completeDelivery(snapshot: JobSnapshot): Promise<void> {
    const pending=this.pendingDelivery;
    if(!pending||pending.jobId!==snapshot.id||activeJob(snapshot))return;
    this.pendingDelivery=undefined;
    if(snapshot.state!=='completed'||snapshot.exitCode!==0)return;
    this.delivering.set(true);
    try {
      await deliverProject(pending.folder,pending.runId,await this.api.project(pending.runId));
      this.deliveryNotice.set('Exported to '+pending.folder.name+'/'+pending.runId);
      try { localStorage.removeItem(this.destinationKey()); } catch { /* optional browser storage */ }
    } catch(error) {
      this.error.set('Tests remain in the canonical output. Selected folder export failed: '+this.errorMessage(error));
    } finally { this.delivering.set(false); }
  }

  private errorMessage(error: unknown): string {
    if(typeof error==='object'&&error!==null&&'error' in error){
      const body=error.error;
      if(typeof body==='object'&&body!==null&&'message' in body)return String(body.message);
    }
    return error instanceof Error?error.message:'Unable to reach the local Testing Studio API.';
  }
}
