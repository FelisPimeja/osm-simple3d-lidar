#!/usr/bin/env python3
"""Generate bounded static COPC indices from the mirror's DBF file metadata, not point data."""
import argparse
import json
import math
from pathlib import Path
import re
import struct
import urllib.request

ROOT=Path(__file__).resolve().parents[1]
ENDPOINT='https://open-lidar-data.s3.eu-central-1.amazonaws.com/'
DATASETS={
 'noaa':dict(path='data/US/NOAA/NGS_Topobathy_Lidar_2021_South_Tampa_Bay/',stem='files_bbox_NGS_Topobathy_Lidar_2021_South_Tampa_Bay',output='noaa-tampa-2021.json',name='NOAA Southern Tampa Bay 2021',crs='EPSG:32617',expected=3180,attribution='NOAA NGS, Southern Tampa Bay topobathymetric LiDAR, 2021; COPC: Flai Open LiDAR Data',licenseUrl='https://nauticalcharts.noaa.gov/data/data-licensing.html',sourceUrl='https://www.fisheries.noaa.gov/inport/item/66913',acquisition='2021-01-26 to 2021-02-27',verticalDatum='Source heights retained. NOAA distribution references NAVD88/GEOID18; mirror alignment must be checked.'),
 'england':dict(path='data/UK/DEFRA/LIDAR_2022/',stem='files_bbox_LIDAR_2022',output='ea-england-2022.json',name='Environment Agency England 2022',crs='EPSG:27700',expected=5887,attribution='Environment Agency LiDAR, 2022. Contains public sector information licensed under the Open Government Licence v3.0. COPC: Flai Open LiDAR Data',licenseUrl='https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',sourceUrl='https://dsp.environment.data.gov.uk/dataset/094d4ec8-4c21-4aa6-817f-b7e45843c5e0',acquisition='2022 collection; individual survey dates are encoded in filenames',verticalDatum='Source heights retained; British height datum. No vertical-datum transformation is performed.'),
}

def records(data):
 if len(data)<33:raise ValueError('Truncated DBF')
 count=struct.unpack_from('<I',data,4)[0];header,row=struct.unpack_from('<HH',data,8)
 if not 0<count<=50000 or header<33 or row<2 or header+count*row>len(data):raise ValueError('Invalid DBF layout')
 fields=[];offset=1
 for at in range(32,header-1,32):
  field=data[at:at+32]
  if len(field)!=32:raise ValueError('Invalid DBF fields')
  length=field[16];fields.append((field[:11].split(b'\0')[0].decode('ascii'),offset,length));offset+=length
 if offset!=row:raise ValueError('Inconsistent DBF record length')
 for i in range(count):
  record=data[header+i*row:header+(i+1)*row]
  if record[0]==42:continue
  yield {name:record[start:start+size].decode('utf-8').strip() for name,start,size in fields}

def generate(key):
 spec=DATASETS[key];metadata=ENDPOINT+spec['path']+'shp/'+spec['stem']+'.dbf'
 with urllib.request.urlopen(metadata,timeout=60) as response:
  data=response.read(16*1048576+1)
 if len(data)>16*1048576:raise ValueError('Metadata exceeds 16 MiB')
 files=[];seen=set()
 for record in records(data):
  name=record['fname']
  if not re.fullmatch(r'[A-Za-z0-9._-]+\.copc\.laz',name):raise ValueError('Unexpected filename '+name)
  if name in seen:raise ValueError('Duplicate filename '+name)
  seen.add(name)
  if int(record['epsg'])!=int(spec['crs'].split(':')[1]):raise ValueError('Mixed or missing CRS')
  bounds=json.loads(record['bbox3D'])
  if len(bounds)!=6 or not all(isinstance(v,(int,float)) and math.isfinite(v) for v in bounds) or any(bounds[i]>bounds[i+3] for i in range(3)):raise ValueError('Invalid recorded bounds')
  points=int(record['points'])
  if points<1:raise ValueError('Empty file in metadata')
  files.append(dict(id=name.removesuffix('.copc.laz'),url=name,bounds=bounds,pointCount=points))
 if len(files)!=spec['expected']:raise ValueError(f'Unexpected file count: {len(files)}; review upstream changes before updating')
 files.sort(key=lambda f:f['id'])
 index=dict(version=2,name=spec['name'],crs=spec['crs'],baseUrl=ENDPOINT+spec['path']+'copc/',attribution=spec['attribution'],licenseUrl=spec['licenseUrl'],sourceUrl=spec['sourceUrl'],acquisition=spec['acquisition'],verticalDatum=spec['verticalDatum'],metadataUrl=metadata,files=files)
 encoded=json.dumps(index,separators=(',',':'),ensure_ascii=False)+'\n'
 if len(encoded.encode())>4*1048576:raise ValueError('Index exceeds browser budget; split the survey')
 (ROOT/'public/sources'/spec['output']).write_text(encoded)
 print(f"{key}: {len(files)} files, {len(encoded.encode()):,} index bytes; no point data downloaded")

if __name__=='__main__':
 parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('source',nargs='?',default='all',choices=['noaa','england','all']);args=parser.parse_args()
 for key in DATASETS if args.source=='all' else [args.source]:generate(key)
