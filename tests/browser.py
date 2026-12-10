"""Real Chromium integration checks. Requires Python Playwright and Chromium."""
import os, subprocess, time, tempfile, io, zipfile, json, shutil
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
port=4178
server=subprocess.Popen(['node','scripts/serve.mjs'],cwd=ROOT,env={**os.environ,'PORT':str(port)},stdout=subprocess.DEVNULL)
base=f'http://127.0.0.1:{port}/'
errors=[]
try:
 time.sleep(.4)
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),args=['--no-sandbox'])
  context=browser.new_context(viewport={'width':1440,'height':900},accept_downloads=True)
  page=context.new_page();page.on('pageerror',lambda err:errors.append(str(err)))
  page.goto(base);expect(page.get_by_role('heading',name='Make anything flow.')).to_be_visible()
  (ROOT/'docs'/'screenshots').mkdir(exist_ok=True)
  page.screenshot(path=ROOT/'docs'/'screenshots'/'home.png')
  page.get_by_role('button',name='Quick tools',exact=True).click();page.get_by_role('textbox',name='Search tools').fill('Uppercase');page.get_by_role('button',name='Uppercase',exact=False).click()
  page.get_by_role('button',name='Run tool').click();expect(page.get_by_role('alert')).to_contain_text('Enter some input text')
  page.get_by_role('textbox',name='Runtime text').fill('hello world');page.get_by_role('button',name='Run tool').click();expect(page.locator('.inline-result')).to_have_text('HELLO WORLD')
  page.get_by_role('textbox',name='Runtime text').fill('second run');page.get_by_role('button',name='Run tool').click();expect(page.locator('.inline-result')).to_have_text('SECOND RUN')
  print('PASS: quick tools visible output, missing input message and rerun')
  page.get_by_role('button',name='Templates',exact=True).click()
  page.get_by_role('combobox',name='Template difficulty').select_option('advanced')
  page.get_by_role('textbox',name='Search templates').fill('Verified file archive')
  expect(page.get_by_role('button',name='Verified file archive',exact=False)).to_be_visible()
  page.get_by_role('button',name='Verified file archive',exact=False).click()
  expect(page.get_by_role('heading',name='Verified file archive')).to_be_visible();page.get_by_role('button',name='Edit workflow').click();expect(page.locator('.node')).to_have_count(5)
  page.get_by_role('button',name='FlowKit',exact=True).click()
  page.get_by_role('button',name='Create workflow',exact=True).click()
  search=page.get_by_role('textbox',name='Search nodes');search.fill('Text input');page.get_by_role('button',name='Text input',exact=True).click()
  search.fill('Uppercase');page.get_by_role('button',name='Uppercase',exact=True).click()
  expect(page.locator('.edge-path')).to_have_count(1)
  # Remove and reconnect via keyboard-accessible inspector.
  page.get_by_role('button',name='Remove connection').click();expect(page.locator('.edge-path')).to_have_count(0)
  page.locator('.inspector select').select_option(index=1);expect(page.locator('.edge-path')).to_have_count(1)
  page.get_by_role('textbox',name='Workflow name').fill('Browser test');page.get_by_role('textbox',name='Workflow name').press('Tab')
  page.get_by_role('textbox',name='Runtime text').fill('FlowKit works!');page.get_by_role('button',name='Run workflow').click()
  expect(page.get_by_text('Completed · 1 outputs',exact=False)).to_be_visible(timeout=10000)
  with page.expect_download() as dl: page.get_by_role('button',name='Download output.txt').click()
  assert dl.value.path().read_text()=='FLOWKIT WORKS!'
  page.get_by_role('button',name='Preview',exact=True).click();expect(page.locator('dialog pre')).to_have_text('FLOWKIT WORKS!');page.get_by_role('button',name='Close preview').click()
  with page.expect_download() as dl:page.get_by_role('button',name='Export',exact=True).click()
  workflow_json=dl.value.path().read_bytes();assert json.loads(workflow_json)['name']=='Browser test';assert b'FlowKit works!' not in workflow_json
  page.get_by_role('button',name='My workflows',exact=True).click();expect(page.get_by_role('heading',name='Browser test')).to_be_visible()
  page.reload();expect(page.get_by_role('heading',name='Browser test')).to_be_visible();page.get_by_role('button',name='Open',exact=True).click();expect(page.get_by_role('textbox',name='Runtime text')).to_have_value('')
  with page.expect_file_chooser() as fc:page.get_by_role('button',name='Import',exact=True).click()
  fc.value.set_files({'name':'browser.flowkit.json','mimeType':'application/json','buffer':workflow_json});expect(page.locator('.node')).to_have_count(2)
  print('PASS: visual workflow create/connect, execution, actual download, preview, export/import, persistence and runtime privacy')
  page.get_by_role('button',name='Templates',exact=True).first.click();page.get_by_role('button',name='Image optimizer',exact=False).click()
  image=io.BytesIO();Image.new('RGB',(48,24),(235,40,30)).save(image,format='PNG');png=image.getvalue()
  page.get_by_role('button',name='Run workflow').click();expect(page.get_by_role('alert')).to_contain_text('Choose input files')
  page.get_by_role('spinbutton',name='Width').fill('32');page.get_by_role('spinbutton',name='Width').press('Tab');page.get_by_role('spinbutton',name='Height').fill('32');page.get_by_role('spinbutton',name='Height').press('Tab')
  page.get_by_label('Choose input files').set_input_files({'name':'fixture.png','mimeType':'image/png','buffer':png});page.get_by_role('button',name='Run workflow').click();expect(page.get_by_text('Completed · 1 outputs',exact=False)).to_be_visible(timeout=15000)
  with page.expect_download() as dl:page.get_by_role('button',name='Download results.zip').click()
  with zipfile.ZipFile(dl.value.path()) as z:
   assert z.namelist()==['fixture.webp'];im=Image.open(io.BytesIO(z.read('fixture.webp')));assert im.size==(32,16);assert im.format=='WEBP'
  page.screenshot(path=ROOT/'docs'/'screenshots'/'studio.png')
  print('PASS: image optimizer template, missing-file validation, parameter configuration and verified ZIP/WebP dimensions')
  page.get_by_role('button',name='Quick tools',exact=True).click();page.get_by_role('textbox',name='Search tools').fill('Images to PDF');page.get_by_role('button',name='Images to PDF',exact=False).click();page.get_by_label('Choose input files').set_input_files({'name':'fixture.png','mimeType':'image/png','buffer':png});page.get_by_role('button',name='Run tool').click();expect(page.get_by_text('Completed · 1 outputs',exact=False)).to_be_visible(timeout=10000)
  with page.expect_download() as dl:page.get_by_role('button',name='Download images.pdf').click()
  import fitz
  with fitz.open(stream=dl.value.path().read_bytes(),filetype='pdf') as pdf:
   assert len(pdf)==1 and pdf[0].get_images();assert pdf[0].rect.width==48
  print('PASS: real PDF generated and independently parsed')
  page.get_by_role('button',name='Quick tools',exact=True).click();page.get_by_role('textbox',name='Search tools').fill('Background remover');page.get_by_role('button',name='Background remover',exact=False).click()
  from PIL import ImageDraw
  photo=Image.new('RGB',(48,48),'white');ImageDraw.Draw(photo).rectangle((12,12,35,35),fill=(200,0,0));fixture=io.BytesIO();photo.save(fixture,format='PNG')
  page.get_by_label('Choose input files').set_input_files({'name':'product.png','mimeType':'image/png','buffer':fixture.getvalue()});expect(page.locator('#input-preview img')).to_be_visible();page.get_by_role('button',name='Run tool').click();expect(page.get_by_text('Completed · 1 outputs',exact=False)).to_be_visible(timeout=15000)
  with page.expect_download() as dl:page.get_by_role('button',name='Download product-transparent.png').click()
  transparent=Image.open(dl.value.path()).convert('RGBA');assert transparent.getpixel((0,0))[3]==0;assert transparent.getpixel((24,24))==(200,0,0,255)
  page.screenshot(path=ROOT/'docs'/'screenshots'/'background-remover.png');print('PASS: background remover, original preview and real transparent PNG')

  page.get_by_role('button',name='Settings',exact=True).click();page.get_by_label('Theme').select_option('dark');expect(page.locator('html')).to_have_attribute('data-theme','dark');page.screenshot(path=ROOT/'docs'/'screenshots'/'settings-dark.png')
  page.get_by_label('Theme').select_option('light');page.get_by_role('button',name='Templates',exact=True).click();page.get_by_role('button',name='Text cleanup pipeline',exact=False).click()
  page.evaluate('navigator.serviceWorker.ready');page.wait_for_function('navigator.serviceWorker.controller !== null');context.set_offline(True);page.reload();expect(page.get_by_role('button',name='Run workflow')).to_be_visible();page.get_by_role('textbox',name='Runtime text').fill('a\na\n\nb');page.get_by_role('button',name='Run workflow').click();expect(page.get_by_text('Completed · 1 outputs',exact=False)).to_be_visible(timeout=10000)
  with page.expect_download() as dl:page.get_by_role('button',name='Download output.txt').click()
  assert dl.value.path().read_text()=='a\nb';context.set_offline(False)
  print('PASS: appearance settings and offline reload + real worker execution')
  mobile=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=1);mp=mobile.new_page();mp.on('pageerror',lambda e:errors.append(str(e)));mp.goto(base);mp.get_by_role('button',name='Templates',exact=True).click();mp.get_by_role('button',name='Text cleanup pipeline',exact=False).click();expect(mp.get_by_role('heading',name='Input',exact=True)).to_be_visible();expect(mp.locator('.canvas')).not_to_be_visible();mp.get_by_role('textbox',name='Runtime text').fill('mobile\nmobile');mp.get_by_role('button',name='Run workflow').click();expect(mp.get_by_text('Completed · 1 outputs',exact=False)).to_be_visible(timeout=10000);assert mp.evaluate('document.documentElement.scrollWidth <= innerWidth+1');mp.screenshot(path=ROOT/'docs'/'screenshots'/'mobile.png',full_page=True)
  print('PASS: mobile step editor, no horizontal page overflow, execution')
  assert not errors,errors
  browser.close()
finally:
 server.terminate();server.wait()
