/* ==========================================================================
   ui-config.js  —  محرّك تخصيص الواجهة (MIM89)            v1
   --------------------------------------------------------------------------
   يعمل على أي صفحة تضيف له السطر:   <script src="ui-config.js?v=1"></script>
   (بعد app.js مباشرة). لا يغيّر أي ملف آخر، وكل ما يحفظه من إعدادات يخزّنه
   في مفتاح واحد:  sys_ui_config  (محلياً + السحابة system_store/sys_ui_config)
   وسجل الأزرار في:  sys_ui_registry

   الفهرس (ابحث عن العنوان بالضبط داخل الملف):
     ━━ 1. أدوات مساعدة
     ━━ 2. الإعدادات (قراءة/حفظ/مزامنة السحابة)
     ━━ 3. سجل الأزرار (فحص الصفحة + إعطاء مفاتيح)
     ━━ 4. تطبيق التعديلات على الأزرار
     ━━ 5. الأزرار الجديدة + الزر العائم + الإجراءات
     ━━ 6. التمرير (سحب بالماوس/اللمس المحاكى + أسهم ▲▼)
     ━━ 7. تنسيقات (CSS)
     ━━ 8. لوحة الأدمن «تخصيص الواجهة»
     ━━ 9. التشغيل

   وضع الأمان: افتح أي صفحة بـ  ?uic=off  لتعطيل كل التخصيصات مؤقتاً
   (مثلاً:  cashier.html?uic=off ) لو حصلت مشكلة بسبب إعداد معيّن.
   ========================================================================== */
(function () {
'use strict';
if (window.UIC) return;

/* ━━ 1. أدوات مساعدة ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
const VERSION  = 1;
const CFG_KEY  = 'sys_ui_config';
const REG_KEY  = 'sys_ui_registry';
const SAFE     = /[?&]uic=off\b/.test(location.search);
const MAX_CFG_BYTES = 200000;      // سقف حجم الإعدادات المقبولة من السحابة
const MAX_CUSTOM    = 60;          // أقصى عدد أزرار جديدة
const MAX_OVERRIDES = 600;         // أقصى عدد تعديلات أزرار
// دوال لا يجوز تشغيلها من «زر مخصّص» أبداً (حذف/تصفير/تقفيل/خروج...) حتى لو كانت موجودة بالنظام
const FN_DENY = /(delete|remove|clear|reset|wipe|purge|destroy|erase|logout|signout|close|shift|salary|salaries|expense|restore|import|backup|migrate|fix|resync|owner|pin|password|role|staff|admin)/i;
const PAGE     = ((location.pathname.split('/').pop() || 'index').replace(/\.html?$/i, '')) || 'index';

// خريطة «الدالة ← الملف:السطر» مولّدة من نسخة المشروع (الأسطر تقريبية، ابحث بالاسم)
const CODE_MAP = {"uiSetting":["cashier.html",903],"setUiSetting":["cashier.html",907],"toggleMenuSection":["cashier.html",913],"toggleOptionsPanel":["cashier.html",930],"openOptionsPanel":["cashier.html",936],"syncCalcUI":["cashier.html",962],"setCalcSetting":["cashier.html",968],"toggleCalcSetting":["cashier.html",969],"switchCashierTab":["app.js",1929],"attemptCashierStaffLogin":["cashier.html",1008],"toggleBrandMenu":["cashier.html",1090],"toggleMaintenanceTools":["cashier.html",1102],"togglePlatformRefBox":["cashier.html",1113],"initOfflineMonitor":["cashier.html",1123],"refreshPendingBadge":["cashier.html",1133],"checkForFreshPageVersion":["admin.html",6171],"showPageUpdateBanner":["admin.html",6185],"attemptStaffLogin":["admin.html",2505],"toggleAdminSidebar":["admin.html",2582],"toggleSidebarSystemGroup":["admin.html",2587],"switchAdminTab":["admin.html",2596],"revealCurrentPasswords":["admin.html",2669],"renderRecoveryStatus":["admin.html",2699],"disableRecoveryKeyAdmin":["admin.html",2724],"getRecoveryKeyStatus":["admin.html",2745],"clearCompletedOrdersHistory":["admin.html",2749],"renderBackupStats":["admin.html",2755],"renderCategoryFixerTable":["admin.html",2782],"renderImageManager":["admin.html",2849],"previewManagerImage":["admin.html",2938],"saveManagerImage":["admin.html",2972],"clearManagerImage":["admin.html",2987],"buildPaperMenuHTML":["admin.html",2995],"exportHtmlToPDF":["admin.html",3073],"pickCategoryIcon":["admin.html",3139],"buildSmartMenuHTML":["admin.html",3157],"printSmartMenu":["admin.html",3307],"downloadSmartMenuPDF":["admin.html",3325],"downloadPaperMenuPDF":["admin.html",3331],"printPaperMenu":["admin.html",3337],"computeDeliveryPrice":["admin.html",3371],"openDeliveryMenuEditor":["admin.html",3384],"renderDeliveryMenuEditorTable":["admin.html",3447],"togglePromoMode":["admin.html",3496],"applyPromoToAllItems":["admin.html",3504],"updateDeliveryMenuDraftDiscountedPrice":["admin.html",3520],"updateDeliveryMenuDraftField":["admin.html",3529],"renderDeliveryMenuCategoryToggles":["admin.html",3535],"toggleDeliveryMenuCategory":["admin.html",3558],"toggleDeliveryMenuItemIncluded":["admin.html",3568],"removeDeliveryMenuDraftItem":["admin.html",3574],"addManualDeliveryMenuItem":["admin.html",3580],"updateDeliveryMenuDraftPrice":["admin.html",3605],"recalcDeliveryMenuDraft":["admin.html",3616],"buildFinalDeliveryMenuHTML":["admin.html",3629],"downloadFinalDeliveryMenuPDF":["admin.html",3712],"printFinalDeliveryMenu":["admin.html",3718],"openPlatformSettlementModal":["admin.html",3737],"openManualInvoiceAddModal":["admin.html",3761],"saveManualInvoice":["admin.html",3786],"exportInvoicesArchive":["admin.html",3837],"deleteArchivedInvoices":["admin.html",3889],"renderInvoiceManagerList":["admin.html",3926],"openInvoiceEditModal":["admin.html",4017],"invEsc":["admin.html",4064],"invEditNewTotal":["admin.html",4067],"renderInvEditItems":["admin.html",4072],"invEditUpdateTotal":["admin.html",4090],"invEditSet":["admin.html",4097],"invEditChangeItem":["admin.html",4102],"invEditRemove":["admin.html",4109],"invEditAddItem":["admin.html",4113],"saveInvoiceEdit":["admin.html",4122],"deleteInvoiceFromManager":["admin.html",4182],"renderCashierHeartbeatStatus":["admin.html",4207],"renderOutsideLocationAlert":["admin.html",4253],"renderEmpPendingRequests":["admin.html",4286],"approveEmpRequest":["admin.html",4320],"rejectEmpRequest":["admin.html",4355],"renderEmployeesTab":["admin.html",4367],"openEmployeeForm":["admin.html",4440],"resetEmployeeForm":["admin.html",4446],"saveEmployee":["admin.html",4457],"editEmployee":["admin.html",4499],"deleteEmployee":["admin.html",4516],"findEmployeeById":["admin.html",4526],"openEmployeeDetailModal":["admin.html",4530],"refreshEmpStatement":["admin.html",4541],"getPriceCfg":["admin.html",4604],"loadMenuPriceDisplay":["admin.html",4609],"renderOfferCatsBox":["admin.html",4625],"renderPriceCatsBox":["admin.html",4636],"saveMenuPriceDisplay":["admin.html",4650],"quickSetPriceMode":["admin.html",4662],"openEmpPayModal":["admin.html",4664],"saveEmployeePayment":["admin.html",4680],"addEmployeeDeduction":["admin.html",4716],"addEmployeeAbsenceDay":["admin.html",4730],"deleteEmployeeDeduction":["admin.html",4739],"saveEmployeeAccountSettings":["admin.html",4745],"settleEmployeeAccount":["admin.html",4759],"editEmployeeFinanceRecord":["admin.html",4789],"deleteEmployeeFinanceRecord":["admin.html",4818],"saveTempPlatformPromo":["admin.html",4844],"removeTempPlatformPromo":["admin.html",4864],"loadTempPlatformPromoStatus":["admin.html",4878],"applyBulkPlatformCommission":["admin.html",4897],"openPlatformDiscountModal":["admin.html",4927],"openPlatformPricesModal":["admin.html",4940],"savePlatformPrices":["admin.html",4972],"renderAdminPlatformsList":["admin.html",5001],"openPlatformExportModal":["admin.html",5065],"generatePlatformExportPdf":["admin.html",5072],"buildPlatformMonthGroupHtml":["admin.html",5137],"addPlatformFromAdmin":["admin.html",5221],"deletePlatformFromAdmin":["admin.html",5241],"loadVipSettingsForm":["admin.html",5255],"saveVipSettingsFromAdmin":["admin.html",5262],"loadVipMembersFromCloud":["admin.html",5274],"renderVipMembersList":["admin.html",5287],"getComboDeals":["admin.html",5336],"importPresetComboDeals":["admin.html",5342],"computeComboForPlatform":["admin.html",5391],"resetComboForm":["admin.html",5404],"editComboDeal":["admin.html",5417],"saveComboDeal":["admin.html",5433],"deleteComboDeal":["admin.html",5470],"syncComboToMenuItems":["admin.html",5495],"renderComboDealsList":["admin.html",5554],"exportAllCombosForPlatform":["admin.html",5654],"printComboForPlatform":["admin.html",5715],"repairShiftWindow":["admin.html",5756],"homeEsc":["admin.html",5800],"homeFmt":["admin.html",5804],"homeAddDays":["admin.html",5806],"homeRanges":["admin.html",5812],"homeKey":["admin.html",5817],"homeStamp":["admin.html",5818],"homeAllOrders":["admin.html",5821],"homeAggregate":["admin.html",5834],"homeDrawerCalc":["admin.html",5874],"renderAdminHome":["admin.html",5900],"renderHomeDays":["admin.html",5980],"renderHomeTopItems":["admin.html",6005],"setHomeTopRange":["admin.html",6033],"renderHomePlatforms":["admin.html",6035],"homeMergeIntoLocal":["admin.html",6072],"toggleHomeDrawer":["admin.html",6089],"homeFetchOrdersSince":["admin.html",6092],"refreshAdminHome":["admin.html",6110],"createPinOverlay":["app.js",50],"updateDots":["app.js",100],"showError":["app.js",109],"handleKey":["app.js",123],"closePinOverlay":["app.js",179],"requireOwnerPin":["app.js",188],"requireAdminPin":["app.js",208],"restListCollectionAll":["app.js",407],"staffRestPull":["app.js",428],"cleanPrice":["app.js",559],"parseGpsLinkToLatLng":["app.js",575],"isShortenedMapsLink":["app.js",600],"getItemCategory":["app.js",605],"normalizeArabicArea":["app.js",614],"getBusinessDayString":["app.js",627],"getTodayString":["app.js",643],"mim89SafeText":["app.js",656],"mim89Sanitize":["app.js",659],"mim89MergedIds":["app.js",671],"mim89DropMergedOrders":["app.js",674],"getData":["app.js",679],"safeLocalSet":["app.js",704],"setData":["app.js",768],"getSystemPassword":["app.js",9766],"verifySystemPassword":["app.js",794],"updateAllSystemPasswords":["app.js",815],"setupCloudRealtimeSync":["app.js",866],"setupCategoriesRealtimeSync":["app.js",901],"setupPublicSettingsRealtimeSync":["app.js",937],"setupInvoiceDesignRealtimeSync":["app.js",962],"getInvoiceDesign":["app.js",984],"padReceiptLine":["app.js",991],"pullLatestFromCloud":["app.js",1003],"initData":["app.js",1175],"runSilentStorageMaintenance":["app.js",1283],"sendCashierHeartbeat":["app.js",1314],"getCashierHeartbeatStatus":["app.js",1332],"startPeriodicCloudPull":["app.js",1345],"getLastShiftCloseTs":["app.js",1406],"getShiftStartTs":["app.js",1416],"getShiftStartLabel":["app.js",1441],"startNewShift":["app.js",1447],"getShiftOrders":["app.js",1458],"getShiftExpenses":["app.js",1468],"getShiftSalaries":["app.js",1479],"getStorageUsage":["app.js",1492],"renderStatusBadge":["app.js",1514],"updateSyncIndicator":["app.js",1543],"isCashierBusy":["app.js",1558],"refreshActiveUI":["app.js",1578],"logAudit":["app.js",1624],"notifyMenuUpdated":["app.js",1664],"translateFirestoreError":["app.js",1674],"showCloudErrorBanner":["app.js",1687],"prefetchOrderNumber":["app.js",1721],"consumePrefetchedOrderNumber":["app.js",1722],"getLocalMaxOrderNumberToday":["app.js",1725],"watchDailyOrderCounter":["app.js",1744],"rememberIssuedOrderNumber":["app.js",1757],"getLastIssuedOrderNumberToday":["app.js",1760],"getOrderSequenceLocal":["app.js",1763],"getNextOrderNumberFromCloud":["app.js",1770],"allocateOrderNumber":["app.js",1807],"initCashierPage":["app.js",9854],"showCashierLoginPin":["app.js",1837],"completeCashierLogin":["app.js",1848],"applyIncomingCallerPhone":["app.js",1884],"logoutCashier":["app.js",1920],"togglePrevOrderLinkBox":["app.js",1938],"selectOrderType":["app.js",1948],"selectPaymentMethod":["app.js",1982],"syncEmployeeAccountSelect":["app.js",1991],"getPosCustomerInfo":["app.js",2005],"getPosDeliveryFee":["app.js",2017],"loadPosDeliveryAreas":["app.js",2046],"onPosAreaChanged":["app.js",2062],"lookupCustomerByPhone":["app.js",2065],"addToPosCart":["app.js",2100],"openCashierSizePickerModal":["app.js",2141],"changePosCartQty":["app.js",2159],"clearPosCart":["app.js",2174],"addNoteToCartItem":["app.js",2185],"removeNoteFromCartItem":["app.js",2194],"addCustomItemNotePrompt":["app.js",2201],"toggleFreeDiscount":["app.js",2209],"togglePercentDiscount":["app.js",2232],"promptAmountDiscount":["app.js",2266],"clearAllDiscounts":["app.js",2298],"recalculateActiveDiscount":["app.js",2309],"updateDiscountUIState":["app.js",2321],"applyCouponAtCashier":["app.js",2331],"renderPosTotalsBreakdown":["app.js",2360],"renderPosCart":["app.js",2380],"renderPosCategoriesBar":["app.js",2485],"loadPosDirectMenu":["app.js",2502],"filterPosProducts":["app.js",2546],"loadDriversAndAppDropdowns":["app.js",2568],"openQuickCashModal":["app.js",2605],"setCashGiven":["app.js",2628],"calculateCashChange":["app.js",2633],"proceedToPrintAfterCash":["app.js",2659],"proceedToPrintAfterCashInner":["app.js",2664],"updatePrintStatusBadges":["app.js",2760],"addToKitchenRetryQueue":["app.js",2780],"updateKitchenQueueBanner":["app.js",2791],"startKitchenRetryLoop":["app.js",2818],"retryKitchenQueueNow":["app.js",2826],"manualRetryKitchenQueue":["app.js",2893],"employeeClockIn":["app.js",2906],"employeeClockOut":["app.js",2936],"getEmployeeTodayAttendance":["app.js",2951],"getEmployeeMonthSummary":["app.js",2958],"getEmployeeAccruedSalary":["app.js",2977],"getEmployeeStatement":["app.js",2986],"applyEmployeeDeduction":["app.js",3044],"getStandardWorkHoursPerDay":["app.js",3059],"getEmployeeMonthFinance":["app.js",3065],"submitEmployeeRequest":["app.js",3071],"getTodayMotivationalPhrase":["app.js",3127],"splitShiftAndOvertimeHours":["app.js",3139],"calculateDistanceMeters":["app.js",3150],"getRestaurantLocation":["app.js",3162],"silentlyCaptureClockInLocation":["app.js",3169],"markOrderAsCloudSynced":["app.js",3189],"addToOrderSyncRetryQueue":["app.js",3203],"updateOrderSyncBanner":["app.js",3213],"startOrderSyncRetryLoop":["app.js",3238],"retryOrderSyncQueueNow":["app.js",3243],"resumeOrderSyncQueueIfNeeded":["app.js",3268],"resyncTodayOrdersToCloud":["app.js",3280],"shouldPrintCustomerCopy":["app.js",3317],"buildMiniReceiptLines":["app.js",3325],"buildCustomerReceiptLines":["app.js",3334],"buildKitchenTicketLines":["app.js",3464],"openCashDrawerManually":["app.js",3526],"getPrintBridgeUrl":["app.js",3554],"setPrintBridgeUrl":["app.js",3560],"printBothViaBridge":["app.js",3565],"executeCustomerPrintOnly":["app.js",3711],"executeKitchenPrintOnly":["app.js",3896],"mim89MergeAutoOnlineOrder":["app.js",3966],"tryFinalizeAndClearOrder":["app.js",4015],"getLoyaltySettings":["app.js",4136],"saveLoyaltySettings":["app.js",4151],"getCurrentVipPhone":["app.js",4157],"setCurrentVipPhone":["app.js",4161],"clearCurrentVipPhone":["app.js",4165],"mim89VipCall":["app.js",4172],"signUpLoyaltyMember":["app.js",4203],"logInLoyaltyMember":["app.js",4219],"logOutLoyaltyMember":["app.js",4227],"ensureAnonymousSignedIn":["app.js",4234],"getLoyaltyMemberInfo":["app.js",4248],"getLoyaltyMemberByPhone":["app.js",4267],"awardLoyaltyPoints":["app.js",4280],"redeemLoyaltyPoints":["app.js",4324],"getAllLoyaltyMembers":["app.js",4339],"isLoyaltyMemberBirthdayMonth":["app.js",4346],"reprintCompletedOrder":["app.js",4354],"printStockReport":["app.js",4370],"reprintKitchenOnly":["app.js",4442],"reprintCustomerOnly":["app.js",4475],"getDrawerOpeningFloat":["app.js",4517],"setDrawerOpeningFloat":["app.js",4536],"promptDrawerFloat":["app.js",4544],"openExpenseManagerModal":["app.js",4557],"loadExpenseDropdowns":["app.js",4563],"toggleExpenseTypeFields":["app.js",4580],"recordEmployeeInvoiceAsAdvance":["app.js",4588],"addNewExpenseRecord":["app.js",4602],"renderExpensesList":["app.js",4649],"deleteExpenseRecord":["app.js",4676],"openSalaryManagerModal":["app.js",4687],"renderSalaryForm":["app.js",4693],"addSalaryRecord":["app.js",4705],"renderSalariesList":["app.js",4755],"computeTodaySalesSummary":["app.js",4797],"computeTodayBusinessDaySummary":["app.js",4853],"updateLiveShiftSalesBadge":["app.js",4900],"startLiveSalesBadgeUpdater":["app.js",4911],"openShiftReportModal":["app.js",4921],"renderShiftClosingReport":["app.js",4926],"calculateCashDifference":["app.js",5099],"confirmCloseShiftAndLogout":["app.js",5118],"isPlatformDeliveryName":["app.js",5204],"onPosDriverSelectChanged":["app.js",5213],"getUnsettledDeliveryOrders":["app.js",5299],"getUnsettledPlatformOrders":["app.js",5313],"getPlatformSettlementGroups":["app.js",5318],"toggleElementDisplay":["app.js",5346],"adjustPlatformOrderAmount":["app.js",5354],"settlePlatformMonth":["app.js",5376],"markDeliveryOrderSettled":["app.js",5409],"openPendingDeliveriesModal":["app.js",5446],"renderPendingDeliveriesList":["app.js",5451],"settleDriverAccount":["app.js",5549],"getDriverDailySettlementReport":["app.js",5591],"renderDrawerDriverSettlement":["app.js",5608],"confirmDriverSettlement":["app.js",5661],"openCompletedOrdersModal":["app.js",5670],"renderCompletedOrdersLog":["app.js",5677],"previewCompletedOrder":["app.js",5761],"convertEmployeeInvoiceToCash":["app.js",5792],"openAssignEmployeeInvoice":["app.js",5823],"openChangeServiceTypeModal":["app.js",5875],"toggleChangeServiceFields":["app.js",5910],"saveChangedServiceType":["app.js",5916],"openDailyReportModal":["app.js",5959],"renderDailyReport":["app.js",5968],"openItemsReportModal":["app.js",6039],"getItemCategoryIdByName":["app.js",6058],"renderItemsReport":["app.js",6066],"buildItemsSalesMap":["app.js",6125],"render7DaysComparison":["app.js",6144],"exportItemsReportPDFAndWhatsApp":["app.js",6181],"openDriverSettlementModal":["app.js",6210],"unlockIpadAudio":["app.js",6257],"mim89SoundOn":["app.js",6279],"toggleAlertSound":["app.js",6280],"startContinuousAlert":["app.js",6289],"stopContinuousAlert":["app.js",6300],"startOnlineOrderWatcher":["app.js",6315],"showOnlineOrderBanner":["app.js",6344],"acknowledgeOnlineOrderAlert":["app.js",6363],"playSingleBeep":["app.js",6369],"resolveIncomingCaller":["app.js",6400],"callPingKey":["app.js",6432],"getCallCooldowns":["app.js",6438],"markCallHandled":["app.js",6443],"isCallInCooldown":["app.js",6452],"deleteCallPingDoc":["app.js",6457],"listenForIncomingOrders":["app.js",6465],"loadIncomingCallToPos":["app.js",6589],"mim89OrderArrivalMs":["app.js",6718],"mim89ArrivalText":["app.js",6737],"generateOrderCardHTML":["app.js",6745],"updateOrderStatus":["app.js",6832],"getWaTemplates":["app.js",6857],"normalizeWaPhone":["app.js",6865],"openWaStatusMessage":["app.js",6874],"markOrderPreparing":["app.js",6896],"markOrderOut":["app.js",6904],"ensureWaTemplateEditor":["app.js",6910],"saveWaTemplates":["app.js",6932],"resetWaTemplates":["app.js",6939],"cancelIncomingOrder":["app.js",6947],"quickSaveCallerAsCustomer":["app.js",6973],"saveCustomerRecord":["app.js",7002],"autoSearchCustomerByPhone":["app.js",7035],"fillCustomerData":["app.js",7085],"addCustomerManually":["app.js",7108],"renderAdminCustomers":["app.js",7126],"deleteCustomerRecord":["app.js",7157],"fetchFreshCategoriesFromCloud":["app.js",7178],"saveCategoriesToCloud":["app.js",7193],"addNewMenuCategory":["app.js",7212],"addNewMenuCategoryFromAdminTab":["app.js",7239],"renameMenuCategory":["app.js",7244],"deleteMenuCategory":["app.js",7255],"toggleCategoryPublicVisibility":["app.js",7271],"renderCategoriesManagementList":["app.js",7281],"renderAdminCategories":["app.js",7325],"renderAdminItems":["app.js",7334],"triggerInlineImageUpload":["app.js",7387],"updateItemInline":["app.js",7423],"toggleItemPublish":["app.js",7456],"saveItem":["app.js",7481],"editItem":["app.js",7580],"toggleSizesFields":["app.js",7616],"resetItemForm":["app.js",7621],"deleteItem":["app.js",7638],"handleImageUpload":["app.js",7656],"onImageUrlChanged":["app.js",7702],"isItemOutOfStock":["app.js",7744],"openOutofStockModal":["app.js",7749],"renderOutOfStockList":["app.js",7754],"toggleItemStockStatus":["app.js",7774],"openCouponsManagerModal":["app.js",7784],"renderCouponsList":["app.js",7789],"addNewCoupon":["app.js",7814],"deleteCouponItem":["app.js",7835],"openWorkingHoursModal":["app.js",7842],"saveWorkingHours":["app.js",7854],"isRestaurantCurrentlyOpen":["app.js",7863],"openKitchenNotesManagerModal":["app.js",7879],"renderKitchenNotesList":["app.js",7884],"addKitchenNoteItem":["app.js",7901],"deleteKitchenNoteItem":["app.js",7912],"initAdminPage":["app.js",9898],"renderMenuVisitsStatBox":["app.js",7926],"loadAdminTabsData":["app.js",7958],"loadPrinterSettings":["app.js",7980],"savePrinterSettings":["app.js",7992],"savePrintBridgeSettings":["app.js",8001],"loadInvoiceDesignForm":["app.js",8015],"loadMenuAnnouncementForm":["app.js",8050],"readMenuAnnouncementForm":["app.js",8067],"previewMenuAnnouncement":["app.js",8082],"saveMenuAnnouncement":["app.js",8091],"clearMenuAnnouncement":["app.js",8104],"handleInvoiceLogoUpload":["app.js",8111],"removeInvoiceLogo":["app.js",8149],"saveInvoiceDesign":["app.js",8160],"resetInvoiceDesignToDefault":["app.js",8191],"renderInvoiceDesignPreview":["app.js",8199],"renderAdminAreas":["app.js",8284],"saveDeliveryArea":["app.js",8300],"deleteArea":["app.js",8314],"renderAdminDrivers":["app.js",8320],"setDriverPin":["app.js",8343],"saveDeliveryDriver":["app.js",8356],"deleteDriver":["app.js",8374],"renderAdminCashiers":["app.js",8381],"saveCashier":["app.js",8396],"deleteCashier":["app.js",8412],"renderAuditLog":["app.js",8422],"runCloudDiagnostics":["app.js",8578],"repairCloudSync":["app.js",8702],"finishDiagnostics":["app.js",8719],"testPrintBridge":["app.js",8724],"runTestPrint":["app.js",8755],"exportFullSystemBackup":["app.js",8802],"importFullSystemBackup":["app.js",8838],"renderStorageDiagnostics":["app.js",8870],"migrateOrdersToCloud":["app.js",8889],"cleanupStorage":["app.js",8917],"firestoreRestValueToJs":["app.js",8976],"firestoreRestFieldsToJs":["app.js",8988],"jsValueToFirestoreRest":["app.js",8998],"jsObjectToFirestoreRestFields":["app.js",9015],"restGetDocument":["app.js",9041],"restSetDocument":["app.js",9056],"incrementMenuVisitCounter":["app.js",9143],"fetchPublicMenuItemsOnce":["app.js",9169],"setupPublicMenuRealtimeListener":["app.js",9235],"startHiddenDiagnosticBar":["app.js",9264],"loadPublicMenu":["app.js",9308],"buildMenuAnnouncementHtml":["app.js",9371],"renderMenuAnnouncementBanner":["app.js",9395],"renderPublicMenuUI":["app.js",9413],"filterCategory":["app.js",9505],"getDefaultOfferCatIds":["app.js",9516],"isItemInOfferCategory":["app.js",9521],"isMenuPriceHiddenFor":["app.js",9526],"updateCartBadge":["app.js",9617],"openCartModal":["app.js",9626],"autofillCustomerInfoFromVip":["app.js",9637],"renderCartModalItems":["app.js",9659],"changeCartIndexQty":["app.js",9689],"calculateDeliveryCostPublic":["app.js",9699],"saveOrderLocally":["app.js",9723],"openModal":["app.js",9732],"closeModal":["app.js",9737],"showVersionBadge":["app.js",9742],"getCustomerHistoryByPhone":["app.js",9756],"calculateItemCost":["app.js",9771],"deductInventoryFromRecipe":["app.js",9789],"refreshPendingDeliveryBadge":["app.js",9840],"initInventoryPage":["app.js",9903],"refreshToggle":["app.js",9980],"isTarget":["app.js",9994],"pickMode":["app.js",10001],"show":["app.js",10008],"hide":["app.js",10024],"fire":["app.js",10030],"key":["app.js",10031],"typeChar":["app.js",10035],"backspace":["app.js",10053],"enter":["app.js",10065],"btn":["app.js",10072],"row":["app.js",10078],"render":["app.js",10080]};

// أزرار لا يجوز إخفاؤها (حتى لا يُقفل النظام على صاحبه)
const PROTECTED = ['admin.uiCustomizer', 'header.brand', 'menu.logout', 'pos.print', 'tab.direct'];

const E = s => String(s == null ? '' : s).replace(/[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (n, a, b) => Math.min(b, Math.max(a, Number(n) || a));
const $  = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
const cssAttr = s => String(s).replace(/["\\]/g, '\\$&');

function validColor(c) {
    return typeof c === 'string' &&
        /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*[\d.]+\s*)?\))$/i.test(c.trim());
}
// يقبل: star | fa-star | fa-solid fa-star | fas fa-star | fa-brands fa-whatsapp
function normIcon(v) {
    if (!v) return '';
    const toks = String(v).trim().toLowerCase().split(/\s+/).filter(Boolean);
    let style = 'fa-solid', name = '';
    toks.forEach(t => {
        if (t === 'fas' || t === 'fa-solid') style = 'fa-solid';
        else if (t === 'far' || t === 'fa-regular') style = 'fa-regular';
        else if (t === 'fab' || t === 'fa-brands') style = 'fa-brands';
        else if (t === 'fa') { /* تجاهل */ }
        else name = t.indexOf('fa-') === 0 ? t : 'fa-' + t;
    });
    return /^fa-[a-z0-9-]{1,40}$/.test(name) ? style + ' ' + name : '';
}
function safeUrl(v) {
    v = String(v || '').trim(); if (!v) return null;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = 'https://' + v;
    try { const u = new URL(v); return /^https?:$/.test(u.protocol) ? u.href : null; } catch (_) { return null; }
}
function safePage(v) {
    v = String(v || '').trim();
    return /^[A-Za-z0-9_\-\/]+\.html?(\?[\w=&%.\-]*)?$/.test(v) ? v : null;
}
function toast(msg) {
    const t = document.createElement('div');
    t.setAttribute('data-ui-skip', '1');
    t.className = 'uic-toast'; t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2600);
}
function showNote(title, text) {
    const ov = document.createElement('div');
    ov.className = 'uic-note-ov'; ov.setAttribute('data-ui-skip', '1');
    ov.innerHTML = '<div class="uic-note"><h4></h4><div class="uic-note-body"></div><button type="button">إغلاق</button></div>';
    ov.querySelector('h4').textContent = title || 'ملاحظة';
    ov.querySelector('.uic-note-body').textContent = text || '';
    ov.addEventListener('click', e => { if (e.target === ov || e.target.tagName === 'BUTTON') ov.remove(); });
    document.body.appendChild(ov);
}

/* ━━ 2. الإعدادات ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
const DEF_SETTINGS = {
    showCalculator: true,      // حاسبة النقد قبل الطباعة
    scrollArrows: false,       // أسهم ▲▼ على الشاشة (مغلقة افتراضياً: اللمس يعمل بالسحب)
    dragScroll: true,          // التمرير بسحب الشاشة
    wideScrollbar: true,       // شريط تمرير عريض
    showSectionLabels: false,  // عنوانا «نوع الخدمة» و«طريقة الدفع»
    sidebarWidth: 370,         // عرض الشريط الجانبي (px)
    productCardMin: 128,       // أصغر عرض لبطاقة الصنف (px)
    menuCols: 2                // أعمدة بطاقات البردة
};
let cfg = loadCfg();

function loadCfg() {
    let c = null;
    try { c = JSON.parse(localStorage.getItem(CFG_KEY) || 'null'); } catch (_) {}
    if (!c || typeof c !== 'object' || Array.isArray(c)) c = {};
    c.settings = Object.assign({}, DEF_SETTINGS, (c.settings && typeof c.settings === 'object') ? c.settings : {});
    c.buttons  = (c.buttons && typeof c.buttons === 'object' && !Array.isArray(c.buttons)) ? c.buttons : {};
    c.custom   = Array.isArray(c.custom) ? c.custom.filter(x => x && typeof x === 'object' && /^[\w-]{1,40}$/.test(String(x.id))).slice(0, MAX_CUSTOM) : [];
    const ks = Object.keys(c.buttons);
    if (ks.length > MAX_OVERRIDES) ks.slice(MAX_OVERRIDES).forEach(k => delete c.buttons[k]);
    ks.forEach(k => { const o = c.buttons[k]; if (!o || typeof o !== 'object' || Array.isArray(o)) delete c.buttons[k]; });
    return c;
}
function saveCfg() {
    cfg._ts = Date.now(); cfg.v = VERSION;
    if (typeof setData === 'function') {            // يحفظ محلياً ويرفع للسحابة (system_store)
        try { setData(CFG_KEY, cfg); } catch (_) { try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (__) {} }
    } else {
        try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (_) {}
    }
    applyAll();
}
function getSetting(k, d) { return cfg.settings[k] !== undefined ? cfg.settings[k] : d; }
function setSetting(k, v) { cfg.settings[k] = v; saveCfg(); }

// مزامنة لحظية: أي تعديل من الأدمن يصل لجهاز الكاشير فوراً
function startCloud() {
    let tries = 0;
    const timer = setInterval(() => {
        if (++tries > 60) { clearInterval(timer); return; }
        let dbv = null;
        try { dbv = (typeof db !== 'undefined') ? db : null; } catch (_) {}
        if (!dbv) return;
        clearInterval(timer);
        let ready = Promise.resolve();
        try { if (typeof firebaseAuthReadyPromise !== 'undefined') ready = Promise.resolve(firebaseAuthReadyPromise); } catch (_) {}
        ready.catch(() => {}).then(() => {
            try {
                dbv.collection('system_store').doc(CFG_KEY).onSnapshot(snap => {
                    if (!snap.exists) return;
                    const d = snap.data();
                    if (!d || typeof d.content !== 'string' || d.content === localStorage.getItem(CFG_KEY)) return;
                    if (d.content.length > MAX_CFG_BYTES) { console.warn('UIC: إعدادات سحابية كبيرة جداً - تم تجاهلها'); return; }
                    let parsed = null;
                    try { parsed = JSON.parse(d.content); } catch (_) {}
                    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
                    try { localStorage.setItem(CFG_KEY, d.content); } catch (_) {}
                    cfg = loadCfg(); applyAll();
                    if (ADM.root && document.body.contains(ADM.root)) renderAdmin(ADM.root.id);
                }, () => {});
            } catch (_) {}
        });
    }, 500);
}

/* ━━ 3. سجل الأزرار ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
const BTN_SEL  = 'button, a.sidebar-item, a.gold-btn, a.tab-btn';
const SKIP_SEL = '.pin-keypad, .pin-key, #posProductsGrid, #posCategoriesBar, #posCartList, tbody, ' +
                 '[data-ui-skip], [data-ui-custom], .uic-admin, [id$="Table"], [id$="List"]';
const ORIG = new WeakMap();
let scanCounter = 0;

function firstTextNode(el) {
    for (const n of el.childNodes) if (n.nodeType === 3 && n.nodeValue.trim()) return n;
    return null;
}
function origOf(el) {
    let o = ORIG.get(el);
    if (o) return o;
    const tn = firstTextNode(el), ic = el.querySelector(':scope > i');
    o = {
        text: tn ? tn.nodeValue : '', iconCls: ic ? ic.className : '',
        iconColor: ic ? ic.style.color : '', color: el.style.color, bg: el.style.background,
        parent: el.parentElement, slot: slotOf(el), idx: (scanCounter++) * 10, added: null
    };
    ORIG.set(el, o);
    return o;
}
function slotOf(el) { const s = el.closest('[data-ui-slot]'); return s ? s.getAttribute('data-ui-slot') : ''; }
function slug(t) { return String(t || '').replace(/\s+/g, ' ').trim().slice(0, 24).replace(/[^\w\u0600-\u06FF ]+/g, '').trim().replace(/ /g, '_') || 'btn'; }
function fnsOf(oc) {
    const out = [], re = /([A-Za-z_$][\w$]*)\s*\(/g; let m;
    const bad = { if: 1, function: 1, alert: 1, confirm: 1, prompt: 1, return: 1, getElementById: 1, querySelector: 1, querySelectorAll: 1, setTimeout: 1, closest: 1 };
    while ((m = re.exec(oc || ''))) { if (!bad[m[1]] && out.indexOf(m[1]) < 0) out.push(m[1]); }
    return out.slice(0, 4);
}
function autoSlots(root) {
    const nav = root.querySelector('.sidebar-nav');
    if (nav && !nav.hasAttribute('data-ui-slot')) nav.setAttribute('data-ui-slot', 'sidebar');
}
function keyFor(el, seen) {
    let k = el.getAttribute('data-ui-key');
    if (k) return k;
    let base;
    if (el.id) base = '#' + el.id;
    else {
        const oc = el.getAttribute('onclick') || '';
        const m = oc.match(/([A-Za-z_$][\w$]*)\s*\(\s*(?:'([^']{1,40})'|"([^"]{1,40})")?/);
        if (m) base = m[1] + ((m[2] || m[3]) ? ':' + (m[2] || m[3]) : '');
        else if (el.tagName === 'A' && el.getAttribute('href')) base = 'a:' + el.getAttribute('href').slice(0, 40);
        else base = 't:' + slug(el.textContent);
    }
    k = PAGE_FOR_KEYS + ':' + base;
    const n = seen[k] = (seen[k] || 0) + 1;
    return n > 1 ? k + '#' + n : k;
}
let PAGE_FOR_KEYS = PAGE;

// root = document (الصفحة الحالية) أو وثيقة محلّلة لصفحة أخرى
function collect(root, page) {
    PAGE_FOR_KEYS = page;
    autoSlots(root);
    const seen = {}, out = [];
    root.querySelectorAll(BTN_SEL).forEach(el => {
        if (el.closest(SKIP_SEL)) return;
        const key = keyFor(el, seen);
        if (root === document && !el.getAttribute('data-ui-key')) el.setAttribute('data-ui-key', key);
        let label, icon = '';
        if (root === document) {
            const o = origOf(el);
            label = (el.dataset.uiLabelCalc || o.text || '').replace(/\s+/g, ' ').trim();
            icon = ((o.iconCls || '').match(/fa-(?!solid|regular|brands)[a-z0-9-]+/) || [''])[0];
        } else {
            const tn = firstTextNode(el), ic = el.querySelector(':scope > i');
            label = (el.getAttribute('data-ui-label-calc') || (tn ? tn.nodeValue : '')).replace(/\s+/g, ' ').trim();
            icon = ic ? ((ic.className.match(/fa-(?!solid|regular|brands)[a-z0-9-]+/) || [''])[0]) : '';
        }
        if (!label) label = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30);
        out.push({
            k: key, l: label.slice(0, 40), i: icon,
            f: fnsOf(el.getAttribute('onclick')), s: slotOf(el)
        });
    });
    PAGE_FOR_KEYS = PAGE;
    return out;
}
function getRegistry() { try { return JSON.parse(localStorage.getItem(REG_KEY) || '{}') || {}; } catch (_) { return {}; } }
function saveRegistryPage(page, items) {
    const reg = getRegistry();
    if (JSON.stringify(reg[page] && reg[page].items) === JSON.stringify(items)) return false;
    reg[page] = { ts: Date.now(), items: items };
    if (typeof setData === 'function') { try { setData(REG_KEY, reg); } catch (_) {} }
    else { try { localStorage.setItem(REG_KEY, JSON.stringify(reg)); } catch (_) {} }
    return true;
}
function scanAndRegister() {
    const items = collect(document, PAGE);
    if (!SAFE) saveRegistryPage(PAGE, items);
    return items;
}
// أسماء الدوال المسموح تشغيلها من «زر جديد»: فقط ما هو مستخدم فعلاً كـ onclick بالنظام
function knownFns() {
    const set = new Set(), reg = getRegistry();
    Object.keys(reg).forEach(p => ((reg[p] && reg[p].items) || []).forEach(it => (it.f || []).forEach(f => set.add(f))));
    return set;
}

/* ━━ 4. تطبيق التعديلات على الأزرار ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
function dynBase(el, o) {
    if (el.dataset.uiLocal) {                       // مفتاح محلي بالجهاز: '1' = مطفأ
        let off = false; try { off = localStorage.getItem(el.dataset.uiLocal) === '1'; } catch (_) {}
        const t = off ? el.dataset.uiLabelOff : el.dataset.uiLabelOn;
        if (t) return t;
    }
    if (el.dataset.uiLabelCalc || el.dataset.uiLabelNocalc) {
        const on = cfg.settings.showCalculator !== false;
        const t = on ? el.dataset.uiLabelCalc : el.dataset.uiLabelNocalc;
        if (t) return t;
    }
    return null;
}
function applyEl(el) {
    const key = el.getAttribute('data-ui-key'), o = origOf(el);
    const ov = SAFE ? {} : (cfg.buttons[key] || {});

    // — النص
    const tn = firstTextNode(el), dyn = dynBase(el, o);
    const want = ov.label ? String(ov.label) : dyn;
    if (want) {
        if (tn) { const nv = ' ' + want + ' '; if (tn.nodeValue !== nv) tn.nodeValue = nv; }
        else {
            if (!o.added) { o.added = document.createTextNode(''); el.appendChild(o.added); }
            o.added.nodeValue = ' ' + want + ' ';
        }
    } else {
        if (tn && o.text && tn.nodeValue !== o.text) tn.nodeValue = o.text;
        if (o.added) { o.added.remove(); o.added = null; }
    }

    // — الأيقونة
    let ic = el.querySelector(':scope > i');
    const icon = ov.icon ? normIcon(ov.icon) : '';
    if (icon) {
        if (!ic) { ic = document.createElement('i'); ic.setAttribute('data-uic-icon', '1'); el.insertBefore(ic, el.firstChild); }
        if (ic.className !== icon) ic.className = icon;
    } else if (ic) {
        if (ic.hasAttribute('data-uic-icon')) ic.remove();
        else if (o.iconCls && ic.className !== o.iconCls) ic.className = o.iconCls;
    }

    // — الألوان
    ic = el.querySelector(':scope > i');
    if (ov.color && validColor(ov.color)) { el.style.color = ov.color; if (ic) ic.style.color = ov.color; }
    else { el.style.color = o.color; if (ic && !ic.hasAttribute('data-uic-icon')) ic.style.color = o.iconColor; }
    if (ov.bg && validColor(ov.bg)) el.style.background = ov.bg;
    else el.style.background = o.bg;

    // — الإخفاء (الأزرار الحرجة محمية)
    const hide = !!ov.hidden && PROTECTED.indexOf(key) < 0;
    if (hide) el.setAttribute('data-ui-hidden', '1'); else el.removeAttribute('data-ui-hidden');
}
function slotMap() {
    const m = {};
    $$('[data-ui-slot]').forEach(s => { m[s.getAttribute('data-ui-slot')] = s; });
    return m;
}
function ordOf(el) {
    if (el.hasAttribute('data-ui-custom')) {
        const c = cfg.custom.find(x => 'custom:' + x.id === el.getAttribute('data-ui-key'));
        return (c && c.order != null && c.order !== '') ? Number(c.order) : 100000 + (c ? cfg.custom.indexOf(c) : 0);
    }
    const ov = cfg.buttons[el.getAttribute('data-ui-key')] || {};
    return (ov.order != null && ov.order !== '') ? Number(ov.order) : origOf(el).idx / 10;
}
function arrange() {
    const slots = slotMap();
    // نقل الأزرار بين المناطق حسب الإعداد (أو إعادتها لمكانها الأصلي)
    $$('[data-ui-key]').forEach(el => {
        if (el.hasAttribute('data-ui-custom')) return;
        const o = origOf(el), ov = SAFE ? {} : (cfg.buttons[el.getAttribute('data-ui-key')] || {});
        const dest = ov.slot && slots[ov.slot] ? slots[ov.slot] : o.parent;
        if (dest && el.parentElement !== dest) dest.appendChild(el);
    });
    // ترتيب كل منطقة مع إبقاء العناصر غير المفتاحية (عناوين/فواصل) في مكانها
    Object.keys(slots).forEach(name => {
        const slot = slots[name], kids = Array.from(slot.children), pos = [], keyed = [];
        kids.forEach((c, i) => { if (c.hasAttribute('data-ui-key')) { pos.push(i); keyed.push(c); } });
        const sorted = keyed.slice().sort((a, b) => ordOf(a) - ordOf(b));
        if (sorted.every((c, i) => c === keyed[i])) return;
        const res = kids.slice(); pos.forEach((p, j) => { res[p] = sorted[j]; });
        res.forEach(c => slot.appendChild(c));
    });
    // أقسام البردة الفارغة تختفي
    $$('.menu-section').forEach(sec => {
        const g = $('.menu-grid', sec);
        const any = g && Array.from(g.children).some(c => !c.hasAttribute('data-ui-hidden'));
        sec.style.display = any ? '' : 'none';
    });
    const foot = $('.menu-footer');
    if (foot) foot.style.display = Array.from(foot.children).some(c => !c.hasAttribute('data-ui-hidden')) ? '' : 'none';
}
function applySettings() {
    const s = cfg.settings, rs = document.documentElement.style;
    rs.setProperty('--pos-sidebar-w', clamp(s.sidebarWidth, 280, 560) + 'px');
    rs.setProperty('--pos-card-min',  clamp(s.productCardMin, 90, 260) + 'px');
    rs.setProperty('--menu-cols',     String(clamp(s.menuCols, 1, 3)));
    document.body.classList.toggle('uic-show-labels', !!s.showSectionLabels);
    document.body.classList.toggle('uic-thin-scroll', s.wideScrollbar === false);
    document.body.classList.toggle('uic-no-arrows',   s.scrollArrows === false);
}
function applyAll() {
    if (!document.body) return;
    if (!SAFE) applySettings();
    $$('[data-ui-key]').forEach(el => { if (!el.hasAttribute('data-ui-custom')) applyEl(el); });
    renderCustom();
    arrange();
    updateArrows();
}

/* ━━ 5. الأزرار الجديدة + الزر العائم + الإجراءات ━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
const BTN_CLASS = {
    'menu:quick': 'menu-tile', 'menu:money': 'menu-tile', 'menu:system': 'menu-tile',
    'menu:footer': '', 'options': 'gold-btn btn-sm', 'header': 'uic-hdr-btn', 'float': 'uic-fab-item'
};
function btnClassFor(slotName, slotEl) {
    if (slotEl && slotEl.dataset.uiBtnclass != null) return slotEl.dataset.uiBtnclass;
    if (slotName === 'sidebar') return PAGE === 'cashier' ? 'uic-chip' : 'sidebar-item';
    return BTN_CLASS[slotName] != null ? BTN_CLASS[slotName] : 'gold-btn btn-sm';
}
function validAction(a) {
    return !!a && typeof a === 'object' && ['url', 'tel', 'whatsapp', 'page', 'note', 'fn', 'click'].indexOf(a.type) >= 0;
}
function parseFn(v) {
    const m = String(v || '').trim().match(/^([A-Za-z_$][\w$]*)(?:\(\s*(?:'([^']*)'|"([^"]*)")?\s*\))?$/);
    return m ? { name: m[1], arg: (m[2] != null ? m[2] : m[3]) } : null;
}
function runAction(a, c) {
    try {
        switch (a.type) {
            case 'url':   { const u = safeUrl(a.value); if (!u) return toast('⚠️ الرابط غير صالح'); window.open(u, '_blank', 'noopener'); break; }
            case 'page':  { const p = safePage(a.value); if (!p) return toast('⚠️ اسم الصفحة غير صالح (مثال: inventory.html)'); location.href = p; break; }
            case 'tel':   { const d = String(a.value || '').replace(/[^\d+]/g, ''); if (!d) return toast('⚠️ رقم غير صالح'); location.href = 'tel:' + d; break; }
            case 'whatsapp': {
                const d = String(a.value || '').replace(/\D/g, ''); if (!d) return toast('⚠️ رقم غير صالح');
                window.open('https://wa.me/' + d + (a.text ? '?text=' + encodeURIComponent(a.text) : ''), '_blank', 'noopener'); break;
            }
            case 'note':  showNote(c && c.label, a.value); break;
            case 'click': {
                const t = $('[data-ui-key="' + cssAttr(a.value) + '"]');
                const oc = t ? (t.getAttribute('onclick') || '') : '';
                if (t && !t.hasAttribute('data-ui-custom') && !fnsOf(oc).some(n => FN_DENY.test(n))) t.click();
                else toast('⚠️ هذا الزر غير موجود أو غير مسموح'); break;
            }
            case 'fn': {
                const f = parseFn(a.value);
                if (!f || FN_DENY.test(f.name) || !knownFns().has(f.name) || typeof window[f.name] !== 'function') return toast('⚠️ هذه الدالة غير مسموحة لزر مخصّص');
                if (f.arg != null) window[f.name](f.arg); else window[f.name](); break;
            }
        }
    } catch (e) { console.error('UIC action', e); toast('⚠️ تعذّر تنفيذ الزر'); }
}
function buildCustomBtn(c, slotName, slotEl) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('data-ui-custom', '1');
    b.setAttribute('data-ui-key', 'custom:' + c.id);
    const cls = btnClassFor(slotName, slotEl);
    b.className = 'uic-custom ' + cls;
    const icon = normIcon(c.icon);
    if (icon) { const i = document.createElement('i'); i.className = icon; if (validColor(c.color)) i.style.color = c.color; b.appendChild(i); }
    b.appendChild(document.createTextNode(' ' + (c.label || 'زر') + ' '));
    if (validColor(c.color) && !icon) b.style.color = c.color;
    if (validColor(c.bg)) b.style.background = c.bg;
    b.addEventListener('click', ev => {
        ev.preventDefault();
        if (slotName.indexOf('menu:') === 0) { const m = $('#brandDropdownMenu'); if (m) m.style.display = 'none'; }
        runAction(c.action, c);
    });
    return b;
}
function renderCustom() {
    $$('[data-ui-custom]').forEach(e => e.remove());
    const slots = slotMap(), floaters = [];
    if (!SAFE) cfg.custom.forEach(c => {
        if (!c || c.hidden || !validAction(c.action)) return;
        if (c.page !== PAGE && c.page !== '*') return;
        let name = /^[\w:.\-]+$/.test(c.slot || '') ? c.slot : 'float';
        const slot = name !== 'float' ? slots[name] : null;
        if (!slot) name = 'float';
        const b = buildCustomBtn(c, name, slot);
        if (slot) slot.appendChild(b); else floaters.push(b);
    });
    renderDock(floaters);
}
function renderDock(btns) {
    let dock = $('#uicFloatDock');
    if (!btns.length) { if (dock) dock.remove(); return; }
    if (!dock) {
        dock = document.createElement('div');
        dock.id = 'uicFloatDock'; dock.setAttribute('data-ui-skip', '1');
        dock.innerHTML = '<div class="uic-fab-list"></div><button type="button" class="uic-fab" aria-label="أزرار إضافية">⚡</button>';
        $('.uic-fab', dock).addEventListener('click', () => dock.classList.toggle('open'));
        document.body.appendChild(dock);
    }
    const list = $('.uic-fab-list', dock); list.innerHTML = '';
    btns.forEach(b => { b.addEventListener('click', () => dock.classList.remove('open')); list.appendChild(b); });
}

/* ━━ 6. التمرير ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
// السبب الشائع لعدم التمرير باللمس: شاشات اللمس في أجهزة الكاشير تعمل كـ«ماوس»
// (ضغط فقط، بلا إيماءة سحب). هذا الحل يحوّل السحب بالماوس/اللمس المحاكى إلى تمرير.
let suppressClickUntil = 0;
function scrollerOf(el) {
    for (let n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
        const cs = getComputedStyle(n);
        const oy = /(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 2;
        const ox = /(auto|scroll)/.test(cs.overflowX) && n.scrollWidth  > n.clientWidth  + 2;
        if (oy || ox) return n;
    }
    return null;
}
function initDragScroll() {
    if (window.__uicDrag) return; window.__uicDrag = true;
    let st = null;
    const allowed = () => getSetting('dragScroll', true) !== false && !SAFE &&
        (document.body.classList.contains('cashier-body') || document.body.hasAttribute('data-uic-drag'));
    document.addEventListener('pointerdown', e => {
        if (!allowed() || e.pointerType === 'touch' || e.button !== 0) return;
        if (e.target.closest('input, textarea, select, [contenteditable="true"], .uic-fab, .uic-arrows')) return;
        const sc = scrollerOf(e.target); if (!sc) return;
        if (e.target === sc) {                       // لا نعترض ضغطة على شريط التمرير نفسه
            const r = sc.getBoundingClientRect(), sb = sc.offsetWidth - sc.clientWidth;
            if (sb > 0 && (e.clientX < r.left + sb + 2 || e.clientX > r.right - sb - 2)) return;
        }
        st = { sc, x: e.clientX, y: e.clientY, top: sc.scrollTop, left: sc.scrollLeft, id: e.pointerId, drag: false };
    }, true);
    document.addEventListener('pointermove', e => {
        if (!st || e.pointerId !== st.id) return;
        if (!(e.buttons & 1)) { end(); return; }
        const dx = e.clientX - st.x, dy = e.clientY - st.y;
        if (!st.drag) {
            if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return;
            st.drag = true; document.body.classList.add('uic-dragging');
        }
        st.sc.scrollTop = st.top - dy; st.sc.scrollLeft = st.left - dx;
    }, true);
    function end() {
        if (st && st.drag) suppressClickUntil = Date.now() + 250;   // لا نحسبها ضغطة على زر
        document.body.classList.remove('uic-dragging'); st = null;
    }
    document.addEventListener('pointerup', end, true);
    document.addEventListener('pointercancel', end, true);
    document.addEventListener('click', e => {
        if (Date.now() < suppressClickUntil) { e.stopPropagation(); e.preventDefault(); }
    }, true);
}
// أسهم ▲▼ على الشاشة (للشاشات التي لا تدعم السحب إطلاقاً) — لكل عنصر عليه data-uic-arrows
const ARROWS = [];
function initArrows() {
    $$('[data-uic-arrows]').forEach(sc => {
        if (sc.__uicArr) return; sc.__uicArr = true;
        const box = document.createElement('div');
        box.className = 'uic-arrows'; box.setAttribute('data-ui-skip', '1');
        box.innerHTML = '<button type="button" data-d="-1" aria-label="أعلى">▲</button><button type="button" data-d="1" aria-label="أسفل">▼</button>';
        document.body.appendChild(box);
        box.querySelectorAll('button').forEach(btn => {
            const dir = Number(btn.dataset.d);
            let hold = null, held = false;
            const stop = () => { if (hold) { clearInterval(hold); hold = null; } clearTimeout(btn.__t); };
            btn.addEventListener('pointerdown', e => {
                e.preventDefault(); held = false;
                btn.__t = setTimeout(() => { held = true; hold = setInterval(() => sc.scrollBy({ top: dir * 46 }), 40); }, 320);
            });
            ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => btn.addEventListener(ev, e => {
                const wasDown = btn.__t != null; stop();
                if (ev === 'pointerup' && wasDown && !held) sc.scrollBy({ top: dir * Math.max(120, sc.clientHeight * 0.7), behavior: 'smooth' });
                btn.__t = null;
            }));
        });
        ARROWS.push({ sc, box });
    });
    updateArrows();
}
function updateArrows() {
    ARROWS.forEach(a => {
        const r = a.sc.getBoundingClientRect();
        const vis = getSetting('scrollArrows', false) === true && !SAFE &&
            r.width > 0 && r.height > 0 && a.sc.scrollHeight > a.sc.clientHeight + 6 && a.sc.offsetParent !== null;
        a.box.style.display = vis ? 'flex' : 'none';
        if (!vis) return;
        a.box.style.left   = Math.round(r.left + 8) + 'px';
        a.box.style.top    = Math.round(r.bottom - 92) + 'px';
    });
}

/* ━━ 7. تنسيقات (CSS) ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
function injectCss() {
    if ($('#uicStyle')) return;
    const st = document.createElement('style'); st.id = 'uicStyle';
    st.textContent = `
[data-ui-hidden]{display:none!important}
body.uic-dragging{cursor:grabbing!important}
body.uic-dragging *{pointer-events:none!important}
body.uic-no-arrows .uic-arrows{display:none!important}
.uic-arrows{position:fixed;z-index:950;display:none;flex-direction:column;gap:6px}
.uic-arrows button{width:44px;height:44px;border-radius:50%;border:1px solid var(--gold-primary,#f59e0b);background:rgba(10,10,14,.92);color:var(--gold-bright,#fbbf24);font-size:1.05rem;cursor:pointer;box-shadow:0 3px 12px rgba(0,0,0,.6);touch-action:manipulation;font-family:inherit;padding:0}
.uic-arrows button:active{background:var(--gold-primary,#f59e0b);color:#000}
#uicFloatDock{position:fixed;left:12px;bottom:38px;z-index:900;display:flex;flex-direction:column;align-items:flex-start;gap:6px}
.uic-fab{width:46px;height:46px;border-radius:50%;border:none;background:var(--gold-gradient,#f59e0b);color:#000;font-size:1.2rem;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.6)}
.uic-fab-list{display:none;flex-direction:column;gap:6px}
#uicFloatDock.open .uic-fab-list{display:flex}
.uic-fab-item{background:#14141a;border:1px solid var(--gold-primary,#f59e0b);color:#fff;border-radius:10px;padding:9px 14px;font-weight:800;font-size:.85rem;cursor:pointer;font-family:inherit;display:inline-flex;gap:7px;align-items:center;box-shadow:0 3px 12px rgba(0,0,0,.6)}
.uic-toast{position:fixed;top:70px;left:50%;transform:translateX(-50%);background:#f59e0b;color:#000;padding:10px 18px;border-radius:9px;font-weight:900;z-index:100000;font-family:Tajawal,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.5)}
.uic-note-ov{position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:100000;display:flex;align-items:center;justify-content:center;padding:16px}
.uic-note{background:#111116;border:1px solid var(--gold-primary,#f59e0b);border-radius:14px;padding:18px;max-width:420px;width:100%;max-height:80vh;overflow:auto}
.uic-note h4{color:var(--gold-bright,#fbbf24);margin-bottom:10px}
.uic-note-body{white-space:pre-wrap;line-height:1.8;font-size:.9rem;color:#eee;margin-bottom:14px}
.uic-note button{width:100%;padding:10px;border:none;border-radius:9px;background:var(--gold-gradient,#f59e0b);font-weight:900;cursor:pointer;font-family:inherit}

/* لوحة الأدمن */
.uic-admin{max-width:980px;margin:0 auto;color:var(--text-light,#f0f0f4);font-family:Tajawal,sans-serif}
.uic-admin h3{color:var(--gold-primary,#f59e0b);margin-bottom:4px}
.uic-admin .uic-sub{color:#888;font-size:.8rem;margin-bottom:12px;line-height:1.7}
.uic-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0 14px}
.uic-tabs button{background:#14141a;border:1px solid #252530;color:#aaa;border-radius:9px;padding:9px 14px;font-weight:800;font-size:.82rem;cursor:pointer;font-family:inherit}
.uic-tabs button.on{background:var(--gold-gradient,#f59e0b);color:#000;border-color:var(--gold-bright,#fbbf24)}
.uic-card{background:#111116;border:1px solid #1e1e28;border-radius:12px;padding:12px;margin-bottom:10px}
.uic-row{display:flex;align-items:center;gap:10px;padding:9px 4px;border-bottom:1px solid #1a1a22;flex-wrap:wrap}
.uic-row:last-child{border-bottom:none}
.uic-row .t{flex:1;min-width:200px;font-size:.86rem;font-weight:700}
.uic-row .t small{display:block;color:#777;font-weight:400;margin-top:2px;line-height:1.5}
.uic-admin input[type=text],.uic-admin input[type=number],.uic-admin select,.uic-admin textarea{background:#0d0d11;border:1px solid #2a2a36;color:#fff;border-radius:8px;padding:8px 10px;font-size:.84rem;font-family:inherit;max-width:100%}
.uic-admin input[type=color]{width:42px;height:34px;border:1px solid #2a2a36;border-radius:7px;background:#0d0d11;padding:2px;cursor:pointer}
.uic-admin input[type=checkbox]{width:20px;height:20px;accent-color:#f59e0b}
.uic-btn{background:#1e1e28;border:1px solid #333;color:#fff;border-radius:8px;padding:7px 12px;font-size:.78rem;font-weight:800;cursor:pointer;font-family:inherit}
.uic-btn.gold{background:var(--gold-gradient,#f59e0b);color:#000;border-color:transparent}
.uic-btn.red{background:#3d0d0d;border-color:#ef4444;color:#ef4444}
.uic-btn.sm{padding:4px 9px;font-size:.72rem}
.uic-btn[disabled]{opacity:.4;cursor:not-allowed}
.uic-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px}
.uic-grid label{display:block;font-size:.72rem;color:#999;margin-bottom:3px}
.uic-grid input,.uic-grid select,.uic-grid textarea{width:100%}
.uic-bhead{display:flex;align-items:center;gap:9px;cursor:pointer;flex-wrap:wrap}
.uic-bhead .pv{width:34px;height:34px;border-radius:9px;background:#0d0d11;border:1px solid #2a2a36;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.uic-bhead .nm{flex:1;min-width:140px;font-weight:800;font-size:.85rem}
.uic-bhead .nm small{display:block;color:#666;font-weight:400;font-size:.68rem;direction:ltr;text-align:right}
.uic-tag{font-size:.66rem;padding:2px 7px;border-radius:5px;border:1px solid #444;color:#aaa}
.uic-tag.mod{border-color:#38bdf8;color:#38bdf8}.uic-tag.hid{border-color:#ef4444;color:#ef4444}.uic-tag.new{border-color:#10b981;color:#10b981}
.uic-code{background:#08080b;border:1px dashed #2a2a36;border-radius:8px;padding:9px;margin-top:8px;font-size:.76rem;line-height:1.9;color:#bbb}
.uic-code code{background:#15151c;color:#fbbf24;padding:1px 6px;border-radius:4px;direction:ltr;display:inline-block;font-family:Consolas,monospace;font-size:.74rem}
.uic-guide h4{color:var(--gold-bright,#fbbf24);margin:14px 0 6px}
.uic-guide p,.uic-guide li{font-size:.84rem;line-height:1.9;color:#ccc}
.uic-guide ul,.uic-guide ol{padding-right:20px}
.uic-guide code{background:#15151c;color:#fbbf24;padding:1px 6px;border-radius:4px;direction:ltr;display:inline-block;font-family:Consolas,monospace;font-size:.78rem}
.uic-guide table{width:100%;border-collapse:collapse;font-size:.76rem;margin:6px 0}
.uic-guide th,.uic-guide td{border-bottom:1px solid #1e1e28;padding:6px 8px;text-align:right}
.uic-guide th{color:var(--gold-primary,#f59e0b)}
`;
    document.head.appendChild(st);
}

/* ━━ 8. لوحة الأدمن «تخصيص الواجهة» ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
const ADM = { root: null, tab: 'settings', page: 'cashier', q: '', open: null, editing: null, pages: ['cashier', 'admin', 'inventory', 'costing', 'driver', 'employee', 'print-menu'] };
const PAGE_NAMES = { cashier: 'الكاشير', admin: 'الأدمن', inventory: 'المخزن', costing: 'الخزينة', driver: 'السائق', employee: 'بوابة الموظفين', 'print-menu': 'طباعة المينيو', index: 'المينيو' };
const SLOT_NAMES = {
    'menu:quick': 'البردة ← الأكثر استخداماً', 'menu:money': 'البردة ← الصندوق والمال', 'menu:system': 'البردة ← النظام',
    'menu:footer': 'البردة ← أسفل القائمة', 'sidebar': 'شريط/قائمة جانبية', 'options': 'داخل «خيارات أكثر»', 'header': 'الهيدر العلوي', 'float': 'زر عائم ⚡ (يعمل بأي صفحة)'
};
const ACTION_NAMES = {
    url: 'فتح رابط', page: 'فتح صفحة من النظام', tel: 'اتصال هاتفي', whatsapp: 'رسالة واتساب',
    note: 'عرض ملاحظة/نص', click: 'تشغيل زر موجود بالصفحة', fn: 'تشغيل دالة موجودة بالنظام (متقدم)'
};
const pageName = p => PAGE_NAMES[p] || p;
function slotsFor(page) {
    const set = {};
    if (page === 'cashier') ['menu:quick', 'menu:money', 'menu:system', 'menu:footer', 'sidebar', 'options', 'header'].forEach(s => set[s] = 1);
    const reg = getRegistry();
    ((reg[page] && reg[page].items) || []).forEach(it => { if (it.s) set[it.s] = 1; });
    if (page === PAGE) $$('[data-ui-slot]').forEach(s => { set[s.getAttribute('data-ui-slot')] = 1; });
    const arr = Object.keys(set).map(k => [k, SLOT_NAMES[k] || ('منطقة: ' + k)]);
    arr.push(['float', SLOT_NAMES.float]);
    return arr;
}
function regItems(page) {
    if (page === PAGE) { try { return collect(document, PAGE); } catch (_) {} }
    const reg = getRegistry();
    return (reg[page] && reg[page].items) || [];
}
function codeLoc(fn) {
    const c = CODE_MAP[fn];
    return c ? (c[0] + ' ← السطر ~' + c[1]) : null;
}
function codeInfoHtml(page, it) {
    const parts = [];
    const explicit = it.k.indexOf(':') < 0;
    parts.push('📄 <b>مكان الزر في HTML:</b> افتح <code>' + E(page) + '.html</code> وابحث عن ' +
        (explicit ? '<code>data-ui-key="' + E(it.k) + '"</code>'
                  : (it.k.indexOf('#') === it.k.indexOf(':') + 1 ? '<code>id="' + E(it.k.split(':')[1].replace(/^#/, '')) + '"</code>' :
                     (it.f && it.f[0] ? '<code>onclick="' + E(it.f[0]) + '(</code>' : '<code>' + E(it.l) + '</code>'))));
    if (it.f && it.f.length) {
        it.f.forEach(f => {
            const loc = codeLoc(f);
            parts.push('⚙️ <b>الدالة</b> <code>' + E(f) + '()</code> ← ' +
                (loc ? '<code>' + E(loc) + '</code>' : 'معرّفة داخل ملف الصفحة نفسها (ابحث عن <code>function ' + E(f) + '</code>)'));
        });
    } else parts.push('⚙️ لا يوجد <code>onclick</code> مباشر (الإجراء مربوط من JavaScript، ابحث عن الـ <code>id</code> أو النص).');
    if (it.s) parts.push('📍 <b>المنطقة (slot):</b> <code>' + E(it.s) + '</code>');
    parts.push('🔑 <b>المفتاح:</b> <code>' + E(it.k) + '</code>');
    return '<div class="uic-code">' + parts.join('<br>') + '</div>';
}
function patchBtn(key, patch) {
    const cur = Object.assign({}, cfg.buttons[key] || {});
    Object.keys(patch).forEach(k => {
        const v = patch[k];
        if (v === '' || v == null || v === false) delete cur[k]; else cur[k] = v;
    });
    if (Object.keys(cur).length) cfg.buttons[key] = cur; else delete cfg.buttons[key];
    saveCfg();
}
function tabsHtml() {
    const T = [['settings', '⚙️ الإعدادات العامة'], ['buttons', '🔘 أزرار الصفحات'], ['custom', '➕ أزرار جديدة'], ['guide', '📖 الدليل وأماكن الأكواد'], ['backup', '💾 نسخ / استعادة']];
    return '<div class="uic-tabs">' + T.map(t => '<button type="button" data-act="tab" data-v="' + t[0] + '" class="' + (ADM.tab === t[0] ? 'on' : '') + '">' + t[1] + '</button>').join('') + '</div>';
}
function toggleRow(k, title, sub) {
    return '<div class="uic-row"><div class="t">' + title + (sub ? '<small>' + sub + '</small>' : '') + '</div>' +
        '<input type="checkbox" data-act="set" data-k="' + k + '"' + (getSetting(k, DEF_SETTINGS[k]) !== false ? ' checked' : '') + '></div>';
}
function settingsHtml() {
    const s = cfg.settings;
    return '<div class="uic-card">' +
        toggleRow('showCalculator', '🧮 إظهار حاسبة النقد قبل الطباعة', 'عند الإيقاف: زر الطباعة يطبع مباشرة بالمبلغ كاملاً بدون نافذة الحاسبة. الكاشير أيضاً يغيّرها من «خيارات أكثر» أو من البردة.') +
        toggleRow('showSectionLabels', '🏷️ إظهار عنواني «نوع الخدمة» و«طريقة الدفع»', 'مخفيان افتراضياً لتصغير الواجهة.') +
        toggleRow('scrollArrows', '▲▼ أسهم التمرير على الشاشة', 'تظهر فقط عندما يوجد محتوى أطول من الشاشة. اضغط للتمرير الكبير أو اضغط مطولاً للتمرير المستمر.') +
        toggleRow('dragScroll', '👆 التمرير بسحب الشاشة', 'يحل مشكلة الشاشات اللمسية التي تعمل كماوس (تضغط فقط ولا تتحرك). يعمل بصفحة الكاشير.') +
        toggleRow('wideScrollbar', '📏 شريط تمرير عريض', 'أسهل للإمساك به بالإصبع.') +
        '<div class="uic-row"><div class="t">↔️ عرض الشريط الجانبي بالكاشير (بكسل)<small>من 280 إلى 560. الافتراضي 370.</small></div>' +
        '<input type="number" min="280" max="560" step="10" style="width:100px" data-act="setnum" data-k="sidebarWidth" value="' + E(s.sidebarWidth) + '"></div>' +
        '<div class="uic-row"><div class="t">🍔 أصغر عرض لبطاقة الصنف (بكسل)<small>كلما كبر الرقم قلّ عدد البطاقات بالصف وكبر حجمها. من 90 إلى 260.</small></div>' +
        '<input type="number" min="90" max="260" step="10" style="width:100px" data-act="setnum" data-k="productCardMin" value="' + E(s.productCardMin) + '"></div>' +
        '<div class="uic-row"><div class="t">📋 عدد أعمدة بطاقات البردة</div>' +
        '<select data-act="setnum" data-k="menuCols">' + [1, 2, 3].map(n => '<option value="' + n + '"' + (Number(s.menuCols) === n ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></div>' +
        '</div><p class="uic-sub">كل تغيير يُحفظ فوراً ويصل لأجهزة الكاشير خلال لحظات (يحتاج اتصال بالسحابة).</p>';
}
function buttonsHtml() {
    const pages = ADM.pages.filter(p => p === PAGE || (getRegistry()[p] && getRegistry()[p].items && getRegistry()[p].items.length));
    if (pages.indexOf(ADM.page) < 0) ADM.page = pages[0] || PAGE;
    const q = ADM.q.trim().toLowerCase();
    const items = regItems(ADM.page).filter(it => !q || (it.l + ' ' + it.k + ' ' + (it.f || []).join(' ')).toLowerCase().indexOf(q) >= 0);
    const slots = slotsFor(ADM.page);
    let h = '<div class="uic-card"><div class="uic-grid">' +
        '<div><label>الصفحة</label><select data-act="page">' + pages.map(p => '<option value="' + p + '"' + (p === ADM.page ? ' selected' : '') + '>' + E(pageName(p)) + '</option>').join('') + '</select></div>' +
        '<div><label>بحث</label><input type="text" data-act="q" value="' + E(ADM.q) + '" placeholder="اسم الزر أو الدالة..."></div></div>' +
        '<div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="uic-btn" data-act="scanall">🔄 فحص بقية الصفحات</button>' +
        '<span class="uic-sub" style="margin:0;align-self:center">يجلب أزرار صفحات النظام ليظهر لها خيارات التعديل هنا.</span></div></div>';
    if (!items.length) return h + '<p class="uic-sub">لا توجد أزرار مسجّلة لهذه الصفحة بعد. اضغط «فحص بقية الصفحات» أو افتحها مرة واحدة.</p>';
    items.forEach(it => {
        const ov = cfg.buttons[it.k] || {}, open = ADM.open === it.k, prot = PROTECTED.indexOf(it.k) >= 0;
        const nm = ov.label || it.l, ic = normIcon(ov.icon) || ('fa-solid ' + (it.i || 'fa-square'));
        h += '<div class="uic-card"><div class="uic-bhead" data-act="open" data-k="' + E(it.k) + '">' +
            '<div class="pv"><i class="' + E(ic) + '"' + (validColor(ov.color) ? ' style="color:' + E(ov.color) + '"' : '') + '></i></div>' +
            '<div class="nm">' + E(nm) + '<small>' + E(it.k) + '</small></div>' +
            (Object.keys(ov).length ? '<span class="uic-tag mod">معدّل</span>' : '') + (ov.hidden ? '<span class="uic-tag hid">مخفي</span>' : '') +
            '<span style="color:#666">' + (open ? '▲' : '▼') + '</span></div>';
        if (open) {
            h += '<div class="uic-grid" style="margin-top:10px">' +
                '<div><label>النص الظاهر (فارغ = الأصلي: ' + E(it.l) + ')</label><input type="text" data-act="bf" data-k="' + E(it.k) + '" data-f="label" value="' + E(ov.label || '') + '"></div>' +
                '<div><label>الأيقونة (مثل: star أو fa-solid fa-star)</label><input type="text" data-act="bf" data-k="' + E(it.k) + '" data-f="icon" value="' + E(ov.icon || '') + '" placeholder="' + E(it.i || '') + '"></div>' +
                '<div><label>لون النص/الأيقونة</label><div style="display:flex;gap:6px"><input type="color" data-act="bcol" data-k="' + E(it.k) + '" data-f="color" value="' + (validColor(ov.color) && /^#[0-9a-f]{6}$/i.test(ov.color) ? ov.color : '#fbbf24') + '"><button type="button" class="uic-btn sm" data-act="bclr" data-k="' + E(it.k) + '" data-f="color">مسح</button></div></div>' +
                '<div><label>لون الخلفية</label><div style="display:flex;gap:6px"><input type="color" data-act="bcol" data-k="' + E(it.k) + '" data-f="bg" value="' + (validColor(ov.bg) && /^#[0-9a-f]{6}$/i.test(ov.bg) ? ov.bg : '#1e1e28') + '"><button type="button" class="uic-btn sm" data-act="bclr" data-k="' + E(it.k) + '" data-f="bg">مسح</button></div></div>' +
                '<div><label>المنطقة (انقل الزر لمكان آخر)</label><select data-act="bf" data-k="' + E(it.k) + '" data-f="slot"><option value="">— مكانه الأصلي' + (it.s ? ' (' + E(SLOT_NAMES[it.s] || it.s) + ')' : '') + ' —</option>' +
                    slots.filter(s => s[0] !== 'float').map(s => '<option value="' + E(s[0]) + '"' + (ov.slot === s[0] ? ' selected' : '') + '>' + E(s[1]) + '</option>').join('') + '</select></div>' +
                '<div><label>الترتيب (رقم أصغر = أقرب للبداية)</label><input type="number" data-act="bf" data-k="' + E(it.k) + '" data-f="order" data-num="1" value="' + E(ov.order == null ? '' : ov.order) + '" placeholder="تلقائي"></div>' +
                '<div><label>إخفاء الزر</label><label style="display:flex;gap:8px;align-items:center;color:#ddd;font-size:.84rem"><input type="checkbox" data-act="bhide" data-k="' + E(it.k) + '"' + (ov.hidden ? ' checked' : '') + (prot ? ' disabled' : '') + '> ' + (prot ? 'محمي (لا يمكن إخفاؤه)' : 'مخفي') + '</label></div>' +
                '</div><div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="uic-btn red sm" data-act="breset" data-k="' + E(it.k) + '">↩️ استرجاع الأصل</button></div>' +
                codeInfoHtml(ADM.page, it);
        }
        h += '</div>';
    });
    return h;
}
function customFormHtml() {
    const ed = ADM.editing !== null && cfg.custom.find(c => c.id === ADM.editing) || null;
    const c = ed || { page: PAGE === 'admin' ? 'cashier' : PAGE, slot: 'menu:quick', label: '', icon: '', color: '', bg: '', action: { type: 'note', value: '' }, order: '' };
    const pages = ADM.pages.concat(['*']).filter((p, i, a) => a.indexOf(p) === i);
    const slots = c.page === '*' ? [['float', SLOT_NAMES.float]] : slotsFor(c.page);
    const a = c.action || {};
    let valHtml;
    if (a.type === 'click') {
        const opts = regItems(c.page === '*' ? PAGE : c.page).map(it => '<option value="' + E(it.k) + '"' + (a.value === it.k ? ' selected' : '') + '>' + E(it.l + '  —  ' + it.k) + '</option>').join('');
        valHtml = '<select data-cf="avalue">' + opts + '</select>';
    } else if (a.type === 'fn') {
        valHtml = '<input type="text" list="uicFns" data-cf="avalue" value="' + E(a.value || '') + '" placeholder="مثال: openExpenseManagerModal">' +
            '<datalist id="uicFns">' + Array.from(knownFns()).filter(f => !FN_DENY.test(f)).sort().map(f => '<option value="' + E(f) + '">').join('') + '</datalist>';
    } else if (a.type === 'note') {
        valHtml = '<textarea rows="3" data-cf="avalue" placeholder="النص الذي يظهر عند الضغط">' + E(a.value || '') + '</textarea>';
    } else {
        const ph = { url: 'https://example.com', page: 'inventory.html', tel: '07701234567', whatsapp: '9647701234567 (بصيغة دولية بدون +)' }[a.type] || '';
        valHtml = '<input type="text" data-cf="avalue" value="' + E(a.value || '') + '" placeholder="' + E(ph) + '" style="direction:ltr">';
    }
    return '<div class="uic-card" id="uicCustomForm"><h4 style="color:#fbbf24;margin-bottom:8px">' + (ed ? '✏️ تعديل زر' : '➕ زر جديد') + '</h4><div class="uic-grid">' +
        '<div><label>الصفحة</label><select data-cf="page" data-re="1">' + pages.map(p => '<option value="' + p + '"' + (c.page === p ? ' selected' : '') + '>' + (p === '*' ? 'كل الصفحات (زر عائم)' : E(pageName(p))) + '</option>').join('') + '</select></div>' +
        '<div><label>مكان الزر</label><select data-cf="slot">' + slots.map(s => '<option value="' + E(s[0]) + '"' + (c.slot === s[0] ? ' selected' : '') + '>' + E(s[1]) + '</option>').join('') + '</select></div>' +
        '<div><label>النص</label><input type="text" data-cf="label" value="' + E(c.label) + '"></div>' +
        '<div><label>الأيقونة (مثل: star)</label><input type="text" data-cf="icon" value="' + E(c.icon) + '"></div>' +
        '<div><label>لون الأيقونة</label><input type="color" data-cf="color" value="' + (validColor(c.color) && /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#fbbf24') + '"></div>' +
        '<div><label>لون الخلفية (اختياري)</label><div style="display:flex;gap:6px"><input type="color" data-cf="bg" value="' + (validColor(c.bg) && /^#[0-9a-f]{6}$/i.test(c.bg) ? c.bg : '#1e1e28') + '"><label style="display:flex;gap:5px;align-items:center;color:#aaa;font-size:.74rem"><input type="checkbox" data-cf="bgon"' + (c.bg ? ' checked' : '') + '> استخدمه</label></div></div>' +
        '<div><label>ماذا يفعل الزر؟</label><select data-cf="atype" data-re="1">' + Object.keys(ACTION_NAMES).map(k => '<option value="' + k + '"' + (a.type === k ? ' selected' : '') + '>' + ACTION_NAMES[k] + '</option>').join('') + '</select></div>' +
        '<div><label>القيمة</label>' + valHtml + '</div>' +
        (a.type === 'whatsapp' ? '<div><label>نص الرسالة (اختياري)</label><input type="text" data-cf="atext" value="' + E(a.text || '') + '"></div>' : '') +
        '<div><label>الترتيب (اختياري)</label><input type="number" data-cf="order" value="' + E(c.order == null ? '' : c.order) + '"></div>' +
        '</div><div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="uic-btn gold" data-act="csave">' + (ed ? '💾 حفظ التعديل' : '➕ إضافة الزر') + '</button>' +
        (ed ? '<button type="button" class="uic-btn" data-act="ccancel">إلغاء</button>' : '') + '</div></div>';
}
function customListHtml() {
    if (!cfg.custom.length) return '<p class="uic-sub">لم تضف أي زر جديد بعد.</p>';
    return cfg.custom.map(c => '<div class="uic-card"><div class="uic-bhead" style="cursor:default"><div class="pv"><i class="' + E(normIcon(c.icon) || 'fa-solid fa-square') + '"' + (validColor(c.color) ? ' style="color:' + E(c.color) + '"' : '') + '></i></div>' +
        '<div class="nm">' + E(c.label) + '<small>' + E(pageName(c.page === '*' ? 'كل الصفحات' : c.page)) + ' ← ' + E(SLOT_NAMES[c.slot] || c.slot) + ' | ' + E(ACTION_NAMES[(c.action || {}).type] || '') + '</small></div>' +
        '<span class="uic-tag new">جديد</span>' + (c.hidden ? '<span class="uic-tag hid">مخفي</span>' : '') +
        '<button type="button" class="uic-btn sm" data-act="cedit" data-id="' + E(c.id) + '">✏️ تعديل</button>' +
        '<button type="button" class="uic-btn sm" data-act="chide" data-id="' + E(c.id) + '">' + (c.hidden ? '👁️ إظهار' : '🙈 إخفاء') + '</button>' +
        '<button type="button" class="uic-btn sm" data-act="ctest" data-id="' + E(c.id) + '">▶️ تجربة</button>' +
        '<button type="button" class="uic-btn red sm" data-act="cdel" data-id="' + E(c.id) + '">🗑️</button></div></div>').join('');
}
function guideHtml() {
    const rows = [];
    ADM.pages.forEach(p => {
        const its = regItems(p);
        if (!its.length) return;
        rows.push('<tr><th colspan="3" style="background:#0c0c11">' + E(pageName(p)) + ' — <code>' + E(p) + '.html</code></th></tr>');
        its.forEach(it => {
            const f = (it.f || []).map(x => x + ' ← ' + (codeLoc(x) || 'داخل الصفحة')).join('<br>');
            rows.push('<tr><td>' + E(it.l) + '</td><td><code>' + E(it.k) + '</code></td><td>' + (f || '—') + '</td></tr>');
        });
    });
    return '<div class="uic-card uic-guide">' +
        '<h4>🧭 فكرة النظام بسطرين</h4><p>كل زر في الكاشير (وبقية الصفحات) له <b>مفتاح</b> (<code>data-ui-key</code>). ملف <code>ui-config.js</code> يقرأ إعداداتك من الأدمن (المخزّنة في <code>sys_ui_config</code>) ويطبّقها على الزر بالمفتاح: نص، أيقونة، لون، إخفاء، نقل لمكان آخر، ترتيب. والأزرار الجديدة يرسمها نفس الملف داخل «مناطق» (<code>data-ui-slot</code>) موجودة في الصفحة.</p>' +
        '<h4>🗂️ أين الأكواد؟ (بالملفات)</h4><table><tr><th>الملف</th><th>ماذا فيه</th><th>كيف تجده</th></tr>' +
        '<tr><td><code>cashier.html</code></td><td>شكل شاشة الكاشير: البردة، السلة، النوافذ، وسكريبت صغير للخيارات</td><td>ابحث عن <code>data-ui-key="..."</code> أو <code>data-ui-slot="..."</code></td></tr>' +
        '<tr><td><code>ui-config.js</code></td><td>محرّك التخصيص + إصلاح التمرير + هذه اللوحة</td><td>ابحث عن العناوين <code>━━ 4.</code> <code>━━ 5.</code> <code>━━ 6.</code> <code>━━ 8.</code></td></tr>' +
        '<tr><td><code>admin.html</code></td><td>تبويب «تخصيص الواجهة» (div فارغ + سطر السكريبت)</td><td>ابحث عن <code>tabUiCustomizer</code></td></tr>' +
        '<tr><td><code>app.js</code></td><td>منطق النظام كله: السلة، الخصومات، الطباعة، الحاسبة، الصرفيات...</td><td>ابحث عن <code>function اسم_الدالة</code></td></tr>' +
        '<tr><td><code>style.css</code></td><td>الألوان والأحجام العامة (لم أغيّره)</td><td>ابحث عن اسم الصنف <code>.brand-dropdown</code> الخ</td></tr></table>' +
        '<h4>🛠️ كيف أعدّل زراً موجوداً؟</h4><ol><li>الأدمن ← 🎛️ تخصيص الواجهة ← «أزرار الصفحات».</li><li>اختر الصفحة، اضغط على اسم الزر، غيّر ما تريد (يُحفظ فوراً).</li><li>«استرجاع الأصل» يلغي تعديلاتك على ذلك الزر فقط.</li></ol>' +
        '<h4>➕ كيف أضيف زراً جديداً؟</h4><ol><li>تبويب «أزرار جديدة» ← اختر الصفحة والمكان والنص والأيقونة.</li><li>اختر ما يفعله: رابط/واتساب/اتصال/ملاحظة/فتح صفحة/تشغيل زر موجود.</li><li>أي صفحة غير الكاشير والأدمن: أضف لها سطر السكريبت (انظر تحت) ثم استعمل المكان «زر عائم ⚡».</li></ol>' +
        '<h4>📎 إضافة المحرّك لصفحة أخرى</h4><p>ضع هذا السطر قبل <code>&lt;/body&gt;</code> مباشرة بعد سطر <code>app.js</code>:</p><p><code>&lt;script src="ui-config.js?v=1"&gt;&lt;/script&gt;</code></p><p>لا تضعه بصفحات الزبائن (المينيو العام، VIP، التتبع) حتى لا تزيد قراءات Firestore.</p>' +
        '<h4>🧱 إضافة زر برمجياً داخل HTML</h4><p>اكتب الزر عادياً وأضف له <code>data-ui-key="اسم.فريد"</code> داخل المكان المناسب. أي زر بلا مفتاح يأخذ مفتاحاً تلقائياً (<code>الصفحة:اسم_الدالة</code>) ويظهر هنا أيضاً.</p>' +
        '<h4>🆘 وضع الأمان</h4><p>لو أخفيت أو غيّرت شيئاً وتلخبط الكاشير: افتح <code>cashier.html?uic=off</code> (يعطّل كل التخصيصات مؤقتاً) ثم اصلح من الأدمن، أو اضغط «استرجاع كل شيء» من تبويب نسخ/استعادة.</p>' +
        '<h4>🔎 البحث عن دالة</h4><div class="uic-grid"><input type="text" data-act="fnlookup" placeholder="اكتب اسم دالة مثل openQuickCashModal"></div><div id="uicFnResult" class="uic-code" style="display:none"></div>' +
        '<h4>🗺️ خريطة أزرار الصفحات المسجّلة ← الدوال ← الملفات</h4><p style="color:#888;font-size:.76rem">أرقام الأسطر من نسخة المشروع المرفوعة وقد تتحرك قليلاً بعد تعديلاتك؛ ابحث بالاسم.</p>' +
        '<div style="max-height:420px;overflow:auto"><table><tr><th>الزر</th><th>المفتاح</th><th>الدالة ← مكانها</th></tr>' + rows.join('') + '</table></div></div>';
}
function backupHtml() {
    return '<div class="uic-card"><h4 style="color:#fbbf24;margin-bottom:8px">💾 نسخة احتياطية</h4>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="uic-btn gold" data-act="export">⬇️ تنزيل إعدادات الواجهة (JSON)</button>' +
        '<label class="uic-btn" style="cursor:pointer">⬆️ استيراد ملف<input type="file" accept=".json,application/json" data-act="import" style="display:none"></label></div></div>' +
        '<div class="uic-card"><h4 style="color:#ef4444;margin-bottom:8px">↩️ استرجاع</h4><div style="display:flex;gap:6px;flex-wrap:wrap">' +
        '<button type="button" class="uic-btn red" data-act="resetbtns">استرجاع كل الأزرار لأصلها</button>' +
        '<button type="button" class="uic-btn red" data-act="resetcustom">حذف الأزرار الجديدة</button>' +
        '<button type="button" class="uic-btn red" data-act="resetall">استرجاع كل شيء (إعدادات + أزرار)</button></div></div>';
}
function renderAdmin(rootId) {
    const root = document.getElementById(rootId);
    if (!root) return;
    ADM.root = root;
    root.classList.add('uic-admin');
    const keepFocus = document.activeElement && root.contains(document.activeElement) ? document.activeElement.getAttribute('data-act') : null;
    let body = '';
    if (ADM.tab === 'settings') body = settingsHtml();
    else if (ADM.tab === 'buttons') body = buttonsHtml();
    else if (ADM.tab === 'custom') body = customFormHtml() + customListHtml();
    else if (ADM.tab === 'guide') body = guideHtml();
    else body = backupHtml();
    root.innerHTML = '<h3>🎛️ تخصيص الواجهة</h3><p class="uic-sub">عدّل أي زر، أضف أزراراً جديدة، وتحكّم بخيارات الكاشير. كل شيء يُحفظ فوراً ويصل للأجهزة.</p>' + tabsHtml() + body;
    if (!root.__bound) { root.__bound = true; bindAdmin(root); }
    if (keepFocus === 'q') { const q = $('[data-act="q"]', root); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
}
function readCustomForm() {
    const f = $('#uicCustomForm'); if (!f) return null;
    const v = n => { const el = $('[data-cf="' + n + '"]', f); return el ? el.value : ''; };
    const type = v('atype');
    const label = v('label').trim();
    const action = { type: type, value: v('avalue').trim() };
    if (type === 'whatsapp' && v('atext').trim()) action.text = v('atext').trim();
    const page = v('page'), slot = (page === '*') ? 'float' : v('slot');
    const out = {
        page, slot, label, icon: v('icon').trim(), color: v('color'),
        bg: ($('[data-cf="bgon"]', f) || {}).checked ? v('bg') : '', action,
        order: v('order') === '' ? '' : Number(v('order'))
    };
    return out;
}
function bindAdmin(root) {
    root.addEventListener('click', e => {
        const t = e.target.closest('[data-act]'); if (!t) return;
        const act = t.dataset.act, k = t.dataset.k, id = t.dataset.id;
        if (act === 'tab') { ADM.tab = t.dataset.v; renderAdmin(root.id); }
        else if (act === 'open') { ADM.open = ADM.open === k ? null : k; renderAdmin(root.id); }
        else if (act === 'bclr') { patchBtn(k, { [t.dataset.f]: '' }); renderAdmin(root.id); }
        else if (act === 'breset') { if (confirm('استرجاع هذا الزر لأصله؟')) { delete cfg.buttons[k]; saveCfg(); renderAdmin(root.id); } }
        else if (act === 'scanall') scanRemote(t);
        else if (act === 'csave') saveCustom();
        else if (act === 'ccancel') { ADM.editing = null; renderAdmin(root.id); }
        else if (act === 'cedit') { ADM.editing = id; renderAdmin(root.id); window.scrollTo({ top: 0, behavior: 'smooth' }); }
        else if (act === 'chide') { const c = cfg.custom.find(x => x.id === id); if (c) { c.hidden = !c.hidden; saveCfg(); renderAdmin(root.id); } }
        else if (act === 'ctest') { const c = cfg.custom.find(x => x.id === id); if (c) runAction(c.action, c); }
        else if (act === 'cdel') { if (confirm('حذف هذا الزر نهائياً؟')) { cfg.custom = cfg.custom.filter(x => x.id !== id); saveCfg(); renderAdmin(root.id); } }
        else if (act === 'export') exportCfg();
        else if (act === 'resetbtns') { if (confirm('استرجاع كل الأزرار الموجودة لأصلها؟')) { cfg.buttons = {}; saveCfg(); renderAdmin(root.id); } }
        else if (act === 'resetcustom') { if (confirm('حذف كل الأزرار الجديدة؟')) { cfg.custom = []; saveCfg(); renderAdmin(root.id); } }
        else if (act === 'resetall') { if (confirm('استرجاع كل شيء لحالة المصنع؟')) { cfg = loadDefaults(); saveCfg(); renderAdmin(root.id); } }
    });
    root.addEventListener('change', e => {
        const t = e.target.closest('[data-act],[data-cf]'); if (!t) return;
        const act = t.dataset.act, k = t.dataset.k;
        if (t.dataset.cf) { if (t.dataset.re) { const f = readCustomForm(); stashForm(f); renderAdmin(root.id); } return; }
        if (act === 'set') setSetting(k, t.checked);
        else if (act === 'setnum') setSetting(k, Number(t.value));
        else if (act === 'page') { ADM.page = t.value; ADM.open = null; renderAdmin(root.id); }
        else if (act === 'bf') {
            let v = t.value;
            if (t.dataset.f === 'icon') { v = v.trim(); if (v && !normIcon(v)) { toast('⚠️ اسم أيقونة غير صالح'); return; } }
            if (t.dataset.num) v = v === '' ? '' : Number(v);
            patchBtn(k, { [t.dataset.f]: v }); renderAdmin(root.id);
        }
        else if (act === 'bcol') { patchBtn(k, { [t.dataset.f]: t.value }); renderAdmin(root.id); }
        else if (act === 'bhide') { patchBtn(k, { hidden: t.checked }); renderAdmin(root.id); }
        else if (act === 'import') importCfg(t.files && t.files[0]);
    });
    root.addEventListener('input', e => {
        const t = e.target.closest('[data-act]'); if (!t) return;
        if (t.dataset.act === 'q') { ADM.q = t.value; renderAdmin(root.id); }
        else if (t.dataset.act === 'fnlookup') {
            const box = $('#uicFnResult', root), name = t.value.trim(); if (!box) return;
            if (!name) { box.style.display = 'none'; return; }
            const hits = Object.keys(CODE_MAP).filter(n => n.toLowerCase().indexOf(name.toLowerCase()) >= 0).slice(0, 12);
            box.style.display = 'block';
            box.innerHTML = hits.length ? hits.map(n => '<code>' + E(n) + '</code> ← ' + E(codeLoc(n))).join('<br>') : 'لا توجد دالة بهذا الاسم في النسخة المرفوعة.';
        }
    });
}
let formStash = null;
function stashForm(f) {
    if (!f) return;
    // نبقي ما كتبه المستخدم عند تغيير الصفحة/نوع الإجراء
    const tmp = { id: ADM.editing || '__draft', page: f.page, slot: f.slot, label: f.label, icon: f.icon, color: f.color, bg: f.bg, action: f.action, order: f.order };
    if (ADM.editing) { const c = cfg.custom.find(x => x.id === ADM.editing); if (c) Object.assign(c, tmp, { id: c.id }); }
    else { cfg.__draft = tmp; }
}
function saveCustom() {
    const f = readCustomForm(); if (!f) return;
    if (!f.label) return toast('⚠️ اكتب نص الزر');
    if (f.icon && !normIcon(f.icon)) return toast('⚠️ اسم الأيقونة غير صالح');
    if (f.action.type !== 'note' && !f.action.value) return toast('⚠️ أدخل قيمة الإجراء');
    if (f.action.type === 'url' && !safeUrl(f.action.value)) return toast('⚠️ الرابط غير صالح');
    if (f.action.type === 'page' && !safePage(f.action.value)) return toast('⚠️ اكتب اسم صفحة مثل inventory.html');
    if (f.action.type === 'fn') {
        const p = parseFn(f.action.value);
        if (!p || FN_DENY.test(p.name) || !knownFns().has(p.name)) return toast('⚠️ دالة غير مسموحة (الدوال الحساسة محجوبة) - اختر دالة من القائمة');
    }
    if (ADM.editing) {
        const c = cfg.custom.find(x => x.id === ADM.editing);
        if (c) Object.assign(c, f);
        ADM.editing = null;
    } else {
        if (cfg.custom.length >= MAX_CUSTOM) return toast('⚠️ وصلت الحد الأقصى للأزرار الجديدة');
        cfg.custom.push(Object.assign({ id: 'c' + Date.now().toString(36) + Math.floor(Math.random() * 99) }, f));
    }
    delete cfg.__draft;
    saveCfg(); renderAdmin(ADM.root.id);
    toast('✅ تم الحفظ');
}
function loadDefaults() { return { settings: Object.assign({}, DEF_SETTINGS), buttons: {}, custom: [] }; }
function exportCfg() {
    const blob = new Blob([JSON.stringify(cfg, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'mim89-ui-config-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function importCfg(file) {
    if (!file) return;
    const r = new FileReader();
    r.onload = () => {
        try {
            const c = JSON.parse(r.result);
            if (!c || typeof c !== 'object' || !c.settings) throw new Error('bad');
            if (!confirm('استبدال إعدادات الواجهة الحالية بالملف؟')) return;
            localStorage.setItem(CFG_KEY, JSON.stringify(c)); cfg = loadCfg(); saveCfg(); renderAdmin(ADM.root.id); toast('✅ تم الاستيراد');
        } catch (_) { toast('⚠️ ملف غير صالح'); }
    };
    r.readAsText(file);
}
async function scanRemote(btn) {
    const old = btn.textContent; btn.disabled = true; btn.textContent = '⏳ جاري الفحص...';
    let ok = 0, fail = [];
    for (const p of ADM.pages) {
        if (p === PAGE) continue;
        try {
            const res = await fetch(p + '.html?_uic=' + Date.now(), { cache: 'no-store' });
            if (!res.ok) { fail.push(p); continue; }
            const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
            saveRegistryPage(p, collect(doc, p)); ok++;
        } catch (_) { fail.push(p); }
    }
    btn.disabled = false; btn.textContent = old;
    toast('✅ تم فحص ' + ok + ' صفحة' + (fail.length ? ' — تعذّر: ' + fail.join('، ') : ''));
    renderAdmin(ADM.root.id);
}

/* ━━ 9. التشغيل ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
function init() {
    injectCss();
    scanAndRegister();
    applyAll();
    initDragScroll();
    initArrows();
    updateArrows();
}
window.UIC = {
    version: VERSION, safeMode: SAFE, page: PAGE,
    getSetting, setSetting, applyAll, renderAdmin, runAction,
    getConfig: () => cfg, scan: scanAndRegister, codeMap: CODE_MAP
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
// الصفحات التي تبني واجهتها بعد التحميل: نعيد الفحص والتطبيق مرة بعد ثانية ونصف
setTimeout(() => { try { initArrows(); scanAndRegister(); applyAll(); } catch (e) { console.error('UIC late init', e); } }, 1500);
setInterval(() => { try { updateArrows(); } catch (_) {} }, 700);
window.addEventListener('resize', () => { try { updateArrows(); } catch (_) {} });
window.addEventListener('storage', e => { if (e.key === CFG_KEY) { cfg = loadCfg(); applyAll(); } });
if (!SAFE) startCloud();
})();
