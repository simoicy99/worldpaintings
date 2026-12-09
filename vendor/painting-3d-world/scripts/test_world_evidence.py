"""Regression tests with synthetic images; these are not world acceptance evidence."""
import copy,importlib.util,json,struct,tempfile,unittest,zlib
from pathlib import Path
p=str(Path(__file__).with_name('validate-world-evidence.py'))
s=importlib.util.spec_from_file_location('evidence',p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
def png(color):
 def chunk(t,d):return struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d)&0xffffffff)
 pixels=b''.join(b'\x00'+bytes(color)*80 for _ in range(80))
 return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',80,80,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(pixels))+chunk(b'IEND',b'')
class EvidenceTests(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory(prefix='painting-evidence-fixtures-');self.addCleanup(self.temp.cleanup);self.root=Path(self.temp.name)
  for i in range(10):(self.root/f'{i}.png').write_bytes(png([i*23,80,120]))
  caps=[]
  for i,(v,yaw,pitch)in enumerate([('front',0,-5),('left',90,0),('right',-90,0),('back',180,0),('up',0,65)]):
   caps.append(dict(view=v,file=f'{i}.png',position=[0,1.7,10],yaw=yaw,pitch=pitch,viewport=[800,800],inspected=True,passed=True,observation='Synthetic fixture for validator tests only.'))
  w=dict(id='fixture-only',revision='fixture-v2',status='passed',sky_mode='interior',issues=[],plan={k:'Synthetic spatial plan for a test.' for k in m.VIEWS},hero_features=[dict(feature=f'Fixture distinct feature {i}',source_basis='Synthetic source note',implementation='Synthetic implementation note',passed=True)for i in range(3)],captures=caps,routes=[dict(purpose='Synthetic path test',input='Actual native keyboard fixture',start=[0,1.7,10],end=[i+1,1.7,9],file=f'{5+i}.png',inspected=True,passed=True,observation='Synthetic route inspection note')for i in range(2)],checks={k:dict(passed=True,note='Synthetic check note')for k in m.CHECKS})
  w['checks']['mobile'].update(file='7.png',viewport=[390,390]);self.data=dict(worlds=[w]);self.w=w
 def errors(self,strict=True):return m.validate(self.data,self.root,strict)[0]
 def test_valid_structure(self):self.assertFalse(self.errors())
 def test_missing_direction(self):self.w['captures'].pop(3);self.assertTrue(self.errors())
 def test_wrong_direction(self):self.w['captures'][3]['yaw']=0;self.assertTrue(self.errors())
 def test_same_left_right(self):self.w['captures'][2]['yaw']=90;self.assertTrue(self.errors())
 def test_relocated_direction(self):self.w['captures'][3]['position']=[3,1.7,10];self.assertTrue(self.errors())
 def test_not_looking_up(self):self.w['captures'][4]['pitch']=10;self.assertTrue(self.errors())
 def test_duplicate_picture(self):self.w['captures'][3]['file']='0.png';self.assertTrue(self.errors())
 def test_missing_picture(self):self.w['captures'][3]['file']='missing.png';self.assertTrue(self.errors())
 def test_route_did_not_move(self):self.w['routes'][0]['end']=self.w['routes'][0]['start'];self.assertTrue(self.errors())
 def test_duplicate_route_endpoint(self):self.w['routes'][1]['end']=self.w['routes'][0]['end'];self.assertTrue(self.errors())
 def test_failed_sky_cannot_be_passed(self):self.w['checks']['sky']['passed']=False;self.assertTrue(self.errors())
 def test_failed_hero_cannot_be_passed(self):self.w['hero_features'][0]['passed']=False;self.assertTrue(self.errors())
 def test_feature_copy(self):self.w['hero_features'][1]=copy.deepcopy(self.w['hero_features'][0]);self.assertTrue(self.errors())
 def test_no_human_inspection(self):self.w['captures'][0]['inspected']=False;self.assertTrue(self.errors())
 def test_false_completion_in_batch(self):self.data['worlds'].append(copy.deepcopy(self.w));self.data['worlds'][-1]['id']='other-fixture';self.assertTrue(self.errors())
 def test_invalid_view_type(self):self.w['captures'][0]['view']={};self.assertTrue(self.errors())
 def test_mobile_is_desktop(self):self.w['checks']['mobile']['viewport']=[1200,1200];self.assertTrue(self.errors())
 def test_needs_work_can_record_failed_checks(self):
  self.w['status']='needs-work';self.w['checks']['sky']['passed']=False;self.w['issues']=[dict(kind='observed-defect',note='Synthetic sky defect fixture')]
  self.assertFalse(self.errors(strict=False));self.assertTrue(self.errors(strict=True))
 def test_outdoor_without_zenith(self):self.w['sky_mode']='outdoor';self.assertTrue(self.errors())
 def test_outdoor_with_zenith(self):
  self.w['sky_mode']='outdoor';c=copy.deepcopy(self.w['captures'][4]);c.update(view='zenith',file='8.png',pitch=80);self.w['captures'].append(c);self.assertFalse(self.errors())
 def test_canopy_without_connection(self):
  self.w['sky_mode']='canopy';c=copy.deepcopy(self.w['captures'][4]);c.update(view='zenith',file='8.png',pitch=80);self.w['captures'].append(c);self.assertTrue(self.errors())
 def test_canopy_complete(self):
  self.w['sky_mode']='canopy';c=copy.deepcopy(self.w['captures'][4]);c.update(view='zenith',file='8.png',pitch=80);self.w['captures'].append(c)
  c=copy.deepcopy(c);c.update(view='upper-connection',file='9.png',pitch=60,position=[2,1.7,10]);self.w['captures'].append(c);self.assertFalse(self.errors())
 def test_zenith_cannot_relocate(self):
  self.w['sky_mode']='outdoor';c=copy.deepcopy(self.w['captures'][4]);c.update(view='zenith',file='8.png',pitch=80,position=[2,1.7,10]);self.w['captures'].append(c);self.assertTrue(self.errors())
 def test_unresolved_issue_cannot_pass(self):self.w['issues']=[dict(kind='observed-defect',note='Synthetic defect fixture')];self.assertTrue(self.errors())
 def test_needs_work_explains_why(self):self.w['status']='needs-work';self.assertTrue(self.errors(strict=False))
 def test_malformed_worlds(self):self.assertTrue(m.validate({'worlds':'invalid'},self.root,True)[0])
if __name__=='__main__':unittest.main(verbosity=2)
