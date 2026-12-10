function result = run_lab02(mode, modeNumbers)
%RUN_LAB02 Reproduce the report or demonstrate live motion detection.
%   run_lab02                 - calculations and recorded measurements
%   run_lab02("preview", 1)   - standard Image Acquisition Toolbox preview
%   run_lab02("live", 1)      - live preview and mask at 960 x 540
%   run_lab02("live")         - live measurements for all three resolutions

arguments
    mode (1,1) string {mustBeMember(mode,["report","preview","live"])} = "report"
    modeNumbers (1,:) double {mustBeNonempty,mustBeInteger,mustBeMember(modeNumbers,1:3)} = 1:3
end

folder = fileparts(mfilename('fullpath'));
formats = ["YCbCr422_960x540"; "YCbCr422_1280x720"; "YCbCr422_1920x1080"];
bytesPerPixel = 2;  % YCbCr 4:2:2, 8 bits per component
reserve = 0.30;

outputFolder = '';
if mode ~= "report"
    systemInfo = imaqhwinfo;
    assert(ismember('macvideo',systemInfo.InstalledAdaptors), ...
        'Адаптер macvideo отсутствует в списке imaqhwinfo.');
    adaptor = imaqhwinfo('macvideo');
    camera = find(strcmp({adaptor.DeviceInfo.DeviceName},'FaceTime HD Camera'),1);
    assert(~isempty(camera),'FaceTime HD Camera не найдена.');
    device = adaptor.DeviceInfo(camera);
    assert(all(ismember(formats(modeNumbers),device.SupportedFormats)), ...
        'Камера не поддерживает один из выбранных форматов.');
    fprintf('%s, macvideo, DeviceID %d\n',device.DeviceName,device.DeviceID);
    disp(device.SupportedFormats.');
    if mode == "preview"
        vid = videoinput('macvideo',device.DeviceID,char(formats(modeNumbers(1))));
        cameraCleanup = onCleanup(@() delete(vid));
        preview(vid);
        pause(5);
        stoppreview(vid);
        closepreview(vid);
        result = [];
        return
    end
    outputFolder = tempname;
    mkdir(outputFolder);
    fprintf('Снимки и замеры: %s\n',outputFolder);
    for k = 1:numel(modeNumbers)
        videoFormat = char(formats(modeNumbers(k)));
        measurements(k,1) = lab02_capture(videoFormat, ...
            device.DeviceID, 150, outputFolder); %#ok<AGROW>
    end
    save(fullfile(outputFolder,'measurements.mat'),'measurements');
    fprintf('Текущие замеры\n');
else
    recorded = jsondecode(fileread(fullfile(folder,'lab02_measurements.json')));
    measurements = recorded(modeNumbers);
    fprintf('Замеры из отчета, 150 кадров на режим\n');
end

selected = reshape([measurements.resolution],2,[]).';
resolutionLabel = compose("%d × %d", selected(:,1), selected(:,2));
timestampFPS = [measurements.timestampFPS].';
frameBytes = prod(selected,2) .* bytesPerPixel;
streamMBps = frameBytes .* timestampFPS ./ 1e6;
streamWithReserveMBps = streamMBps .* (1 + reserve);
bandwidth = table(resolutionLabel, timestampFPS, frameBytes, streamMBps, ...
    streamWithReserveMBps);
fprintf('Видеопоток YCbCr422 по медианному интервалу, запас %d %%\n', ...
    round(100*reserve));
displayBandwidth = table(resolutionLabel, compose("%.3f",timestampFPS), ...
    compose("%d",frameBytes), compose("%.3f",streamMBps), ...
    compose("%.3f",streamWithReserveMBps), 'VariableNames', ...
    {'Resolution','MeasuredFPS','FrameBytes','StreamMBps','WithReserveMBps'});
disp(displayBandwidth);

timing = table(resolutionLabel, [measurements.effectiveFPS].', ...
    [measurements.medianMs].', [measurements.p95Ms].', ...
    [measurements.p95DisplayMs].', [measurements.estimatedGaps].', ...
    [measurements.maxBacklog].', ...
    'VariableNames',{'Resolution','EffectiveFPS','ComputeMedianMs', ...
    'ComputeP95Ms','DisplayP95Ms','EstimatedGaps','MaxBacklog'});
disp(timing);

idx = find(modeNumbers == 2,1);
if isempty(idx)
    idx = 1;
end
sample = measurements(idx);
thresholdTable = table([15;25;35], sample.medianArea(:), sample.sampleArea(:), ...
    'VariableNames',{'Threshold','MedianAreaPct','SampleAreaPct'});
fprintf('%s, доля белых пикселей маски. Пара %d–%d\n', ...
    resolutionLabel(idx),sample.sampleFrame-1,sample.sampleFrame);
disp(thresholdTable);

if nargout > 0
    result = struct('bandwidth',bandwidth,'timing',timing, ...
        'thresholds',thresholdTable,'outputFolder',outputFolder);
end
end
